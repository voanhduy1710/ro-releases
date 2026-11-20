import { PNG } from 'pngjs'
import { describe, expect, it } from 'vitest'
import { cutFrame, packSheet } from './pack.ts'
import type { RgbaImage } from './types.ts'

/** A frame filled with values that depend on its number and on the pixel position. */
function testFrame(seed: number, width: number, height: number): RgbaImage {
  const rgba = Buffer.alloc(width * height * 4)
  for (let index = 0; index < rgba.length; index++) rgba[index] = (seed * 31 + index * 7) % 256
  return { width, height, rgba }
}

describe('packSheet', () => {
  const frames = [
    testFrame(1, 37, 36),
    testFrame(2, 114, 165),
    testFrame(3, 1, 1),
    testFrame(4, 64, 3),
    testFrame(5, 0, 0),
    testFrame(6, 116, 164)
  ]
  const sheet = packSheet(frames)

  it('returns identical pixels when a frame is cut back out', () => {
    frames.forEach((frame, index) => {
      const cut = cutFrame(sheet.png, sheet.rects[index]!)
      expect(cut.width).toBe(frame.width)
      expect(cut.height).toBe(frame.height)
      expect(cut.rgba.equals(frame.rgba)).toBe(true)
    })
  })

  it('keeps every rectangle inside the sheet and apart from the others', () => {
    const png = PNG.sync.read(sheet.png)
    expect([png.width, png.height]).toEqual([sheet.width, sheet.height])
    sheet.rects.forEach((rect, index) => {
      expect(rect.x).toBeGreaterThanOrEqual(1)
      expect(rect.y).toBeGreaterThanOrEqual(1)
      expect(rect.x + rect.width).toBeLessThan(sheet.width)
      expect(rect.y + rect.height).toBeLessThan(sheet.height)
      for (const other of sheet.rects.slice(index + 1)) {
        const apart =
          rect.x + rect.width < other.x ||
          other.x + other.width < rect.x ||
          rect.y + rect.height < other.y ||
          other.y + other.height < rect.y
        expect(apart).toBe(true)
      }
    })
  })

  it('packs nothing into a small empty sheet', () => {
    const empty = packSheet([])
    expect(empty.rects).toEqual([])
    expect(PNG.sync.read(empty.png).width).toBeGreaterThan(0)
  })
})
