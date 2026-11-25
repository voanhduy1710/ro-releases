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
})
