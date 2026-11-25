import { createRequire } from 'node:module'
import fs from 'node:fs'
import { describe, expect, it } from 'vitest'
const require = createRequire(import.meta.url)

describe('limitReadFile', () => {
  it('never runs more reads at once than the limit, and still returns every result', async () => {
    const original = fs.promises.readFile
    let active = 0
    let peak = 0
    fs.promises.readFile = (async (path: string) => {
      active++
      peak = Math.max(peak, active)
      await new Promise((resolve) => setTimeout(resolve, 1))
      active--
      return `read:${path}`
    }) as unknown as typeof fs.promises.readFile
    try {
      require('./limited-read-file.js').limitReadFile(3)
      const results = await Promise.all(Array.from({ length: 20 }, (_, i) => fs.promises.readFile(`f${i}`)))
      expect(results).toEqual(Array.from({ length: 20 }, (_, i) => `read:f${i}`))
      expect(peak).toBeLessThanOrEqual(3)
    } finally { fs.promises.readFile = original }
  })

  it('releases the slot when a read rejects, so queued waiters still run', async () => {
    const original = fs.promises.readFile
    let active = 0
    let peak = 0
    fs.promises.readFile = (async (path: string) => {
      active++
      peak = Math.max(peak, active)
      await new Promise((resolve) => setTimeout(resolve, 1))
      active--
      if (path.startsWith('bad')) throw new Error(`fail:${path}`)
      return `read:${path}`
    }) as unknown as typeof fs.promises.readFile
    try {
      require('./limited-read-file.js').limitReadFile(2)
      const names = ['bad0', 'bad1', 'f2', 'f3', 'bad4', 'f5', 'f6']
      const results = await Promise.allSettled(names.map((n) => fs.promises.readFile(n)))
      expect(results.map((r) => r.status)).toEqual(['rejected', 'rejected', 'fulfilled', 'fulfilled', 'rejected', 'fulfilled', 'fulfilled'])
      expect(peak).toBeLessThanOrEqual(2)
      // slots are free again: a fresh batch of 2 runs together
      peak = 0
      await Promise.all([fs.promises.readFile('a'), fs.promises.readFile('b')])
      expect(peak).toBe(2)
    } finally { fs.promises.readFile = original }
  })
})
