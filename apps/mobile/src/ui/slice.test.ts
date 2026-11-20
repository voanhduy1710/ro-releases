import { describe, expect, it } from 'vitest'
import { nineSlice, threeSlice, wholePixels, type Rect } from './slice.ts'

const caps = { left: 14, right: 14, top: 14, bottom: 14 }

/** True when every pixel of a w × h box is covered by some rectangle. */
function coversAll(w: number, h: number, rects: Rect[]): boolean {
  const grid = Array.from({ length: h }, () => Array<boolean>(w).fill(false))
  for (const r of rects) for (let y = r.y; y < r.y + r.height; y++) for (let x = r.x; x < r.x + r.width; x++) grid[y]![x] = true
  return grid.flat().every(Boolean)
}

describe('nineSlice', () => {
  it('places the corners exactly and covers every pixel of the box, for odd sizes too', () => {
    for (const [w, h] of [[360, 200], [361, 199], [28, 28], [100, 29]] as const) {
      const s = nineSlice(w, h, caps)
      expect(s.topLeft).toEqual({ x: 0, y: 0, width: 14, height: 14 })
      expect(s.bottomRight).toEqual({ x: w - 14, y: h - 14, width: 14, height: 14 })
      expect(coversAll(w, h, Object.values(s))).toBe(true)
    }
  })

  it('keeps every rectangle on whole pixels and inside the box', () => {
    for (const r of Object.values(nineSlice(361, 199, caps))) {
      for (const n of [r.x, r.y, r.width, r.height]) expect(Number.isInteger(n)).toBe(true)
      expect(r.x).toBeGreaterThanOrEqual(0)
      expect(r.y).toBeGreaterThanOrEqual(0)
      expect(r.x + r.width).toBeLessThanOrEqual(361)
      expect(r.y + r.height).toBeLessThanOrEqual(199)
    }
  })

  it('lets the stretched edges reach one pixel under the corners', () => {
    const s = nineSlice(100, 80, caps)
    expect(s.top).toEqual({ x: 13, y: 0, width: 72 + 2, height: 14 })
    expect(s.center).toEqual({ x: 13, y: 13, width: 72 + 2, height: 52 + 2 })
  })

  it('grows a box that is smaller than its corners', () => {
    expect(nineSlice(10, 10, caps).bottomRight).toEqual({ x: 14, y: 14, width: 14, height: 14 })
  })
})

describe('threeSlice', () => {
  it('covers a bar whose width is odd', () => {
    const s = threeSlice(81, 40, 12, 12)
    expect(coversAll(81, 40, Object.values(s))).toBe(true)
    expect(s.right).toEqual({ x: 69, y: 0, width: 12, height: 40 })
    expect(s.mid).toEqual({ x: 11, y: 0, width: 57 + 2, height: 40 })
  })

  it('handles caps of different widths (the gauge track)', () => {
    const s = threeSlice(200, 18, 4, 8)
    expect(s.left.width).toBe(4)
    expect(s.right).toEqual({ x: 192, y: 0, width: 8, height: 18 })
  })
})

describe('wholePixels', () => {
  it('rounds a fractional layout size up', () => {
    expect(wholePixels(80.4)).toBe(81)
    expect(wholePixels(80)).toBe(80)
    expect(wholePixels(80.0000001)).toBe(80)
  })
})
