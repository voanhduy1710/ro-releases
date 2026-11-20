import { describe, expect, it } from 'vitest'
import { createRng } from './rng.ts'

describe('createRng', () => {
  it('gives the same sequence for the same seed', () => {
    const a = createRng(42)
    const b = createRng(42)
    for (let i = 0; i < 1000; i++) {
      expect(a.next()).toBe(b.next())
    }
  })

  it('gives different sequences for different seeds', () => {
    expect(createRng(1).next()).not.toBe(createRng(2).next())
  })

  it('stays inside 0 <= x < 1', () => {
    const rng = createRng(7)
    for (let i = 0; i < 10000; i++) {
      const x = rng.next()
      expect(x).toBeGreaterThanOrEqual(0)
      expect(x).toBeLessThan(1)
    }
  })

  it('int is inclusive on both ends and never leaves the range', () => {
    const rng = createRng(3)
    const seen = new Set<number>()
    for (let i = 0; i < 1000; i++) {
      seen.add(rng.int(1, 3))
    }
    expect([...seen].sort()).toEqual([1, 2, 3])
  })

  it('chance(10000) is always true and chance(0) never', () => {
    const rng = createRng(9)
    for (let i = 0; i < 1000; i++) {
      expect(rng.chance(10000)).toBe(true)
      expect(rng.chance(0)).toBe(false)
    }
  })

  it('continues the sequence from a saved state', () => {
    const a = createRng(123)
    a.next()
    a.next()
    const b = createRng(a.state())
    expect(b.next()).toBe(a.next())
  })
})
