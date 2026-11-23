import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'
const require = createRequire(import.meta.url)

describe('Metro cache file-handle limit', () => {
  it('bounds concurrent cache reads and writes while preserving values', async () => {
    const { limitCache } = require('./limited-cache.js')
    let active = 0
    let peak = 0
    const values = new Map<number, number>()
    const io = async (fn: () => unknown) => {
      active++
      peak = Math.max(peak, active)
      if (active > 2) throw new Error('EMFILE')
      await Promise.resolve()
      try { return fn() } finally { active-- }
    }
    const cache = limitCache({ get: (key: number) => io(() => values.get(key)), set: (key: number, value: number) => io(() => values.set(key, value)), clear: () => values.clear() }, 2)
    await Promise.all(Array.from({ length: 100 }, (_, n) => cache.set(n, n * 2)))
    expect(await Promise.all(Array.from({ length: 100 }, (_, n) => cache.get(n)))).toEqual(Array.from({ length: 100 }, (_, n) => n * 2))
    expect(peak).toBe(2)
    cache.clear()
    expect(values.size).toBe(0)
  })

  it('releases a slot on cache failure so queued work can finish', async () => {
    const { limitCache } = require('./limited-cache.js')
    const cache = limitCache({ get: async (key: number) => { if (key === 1) throw new Error('broken cache'); return key }, set: async () => {}, clear: () => {} }, 1)
    expect(await Promise.allSettled([cache.get(1), cache.get(2)])).toEqual([
      { status: 'rejected', reason: expect.any(Error) }, { status: 'fulfilled', value: 2 }
    ])
  })
})
