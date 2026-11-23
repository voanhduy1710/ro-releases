import { describe, expect, it } from 'vitest'
import { GrfSet } from '../grf/grf-set.ts'
import { archiveNames, clientAvailable, clientDir } from '../paths.ts'
import { decodeSpr } from './spr.ts'

/** A palette whose entry N is the colour (N, 2N mod 256, 255 − N). */
function testPalette(): Buffer {
  const palette = Buffer.alloc(1024)
  for (let index = 0; index < 256; index++) {
    palette.set([index, (index * 2) % 256, 255 - index, 0], index * 4)
  }
  return palette
}

function uint16(...values: number[]): Buffer {
  const buffer = Buffer.alloc(values.length * 2)
  values.forEach((value, index) => buffer.writeUInt16LE(value, index * 2))
  return buffer
}

describe('decodeSpr', () => {
  it('unpacks runs of index 0, applies the palette and makes index 0 transparent', () => {
    // 3×2 indexed frame: 5, 0, 0 / 0, 7, 0 — packed as 5, (0,3), 7, (0,1).
    const packed = Buffer.from([5, 0, 3, 7, 0, 1])
    const file = Buffer.concat([
      Buffer.from('SP'),
      Buffer.from([1, 2]),
      uint16(1, 0),
      uint16(3, 2, packed.length),
      packed,
      testPalette()
    ])
    const spr = decodeSpr(file)
    expect(spr.version).toBe(0x201)
    expect(spr.frames).toHaveLength(1)
    expect([...spr.frames[0]!.indices!]).toEqual([5, 0, 0, 0, 7, 0])
    expect(spr.palette).toEqual(testPalette())
    const pixels = [...spr.frames[0]!.rgba]
    expect(pixels).toEqual([
      ...[5, 10, 250, 255], ...[0, 0, 0, 0], ...[0, 0, 0, 0],
      ...[0, 0, 0, 0], ...[7, 14, 248, 255], ...[0, 0, 0, 0]
    ])
  })

  it('reads unpacked frames of version 2.0', () => {
    const file = Buffer.concat([
      Buffer.from('SP'),
      Buffer.from([0, 2]),
      uint16(1, 0),
      uint16(2, 1),
      Buffer.from([0, 9]),
      testPalette()
    ])
    expect([...decodeSpr(file).frames[0]!.rgba]).toEqual([0, 0, 0, 0, 9, 18, 246, 255])
  })

  it('recolors indexed pixels only and keeps transparent index zero with an alternate palette', () => {
    const file = Buffer.concat([
      Buffer.from('SP'), Buffer.from([0, 2]), uint16(1, 1),
      uint16(2, 1), Buffer.from([0, 9]),
      uint16(1, 1), Buffer.from([128, 30, 20, 10]), testPalette()
    ])
    const alternate = Buffer.alloc(1024, 123)
    const base = decodeSpr(file)
    const dyed = decodeSpr(file, alternate)
    expect([...dyed.frames[0]!.rgba]).toEqual([0, 0, 0, 0, 123, 123, 123, 255])
    expect(dyed.frames[0]!.indices).toEqual(base.frames[0]!.indices)
    expect(dyed.frames[1]!.rgba).toEqual(base.frames[1]!.rgba)
    expect(() => decodeSpr(file, Buffer.alloc(1000))).toThrow(/1024/)
  })

  it('turns true-colour frames the right way up and into R, G, B, A order', () => {
    // 1×2 frame stored bottom row first, each pixel as A, B, G, R.
    const bottom = [255, 30, 20, 10]
    const top = [128, 60, 50, 40]
    const file = Buffer.concat([
      Buffer.from('SP'),
      Buffer.from([1, 2]),
      uint16(0, 1),
      uint16(1, 2),
      Buffer.from([...bottom, ...top]),
      testPalette()
    ])
    const spr = decodeSpr(file)
    expect(spr.rgbaCount).toBe(1)
    expect([...spr.frames[0]!.rgba]).toEqual([40, 50, 60, 128, 10, 20, 30, 255])
  })

  it('rejects files that are not sprites or are cut short', () => {
    expect(() => decodeSpr(Buffer.from('XX000000'))).toThrow(/not a SPR/)
    const cut = Buffer.concat([Buffer.from('SP'), Buffer.from([1, 2]), uint16(1, 0), uint16(4, 4, 2), Buffer.from([1, 2]), testPalette()])
    expect(() => decodeSpr(cut)).toThrow(/ends after/)
  })

  it.skipIf(!clientAvailable)('decodes Anubis: every frame has width × height pixels', () => {
    const grf = GrfSet.open(clientDir, archiveNames)
    try {
      const spr = decodeSpr(grf.read('data\\sprite\\몬스터\\anubis.spr'))
      expect(spr.frames.length).toBeGreaterThan(0)
      expect(spr.frames.length).toBe(spr.indexedCount + spr.rgbaCount)
      for (const frame of spr.frames) expect(frame.rgba.length).toBe(frame.width * frame.height * 4)
      // A monster frame is a figure on a transparent background: its corner is see-through, its middle is not empty.
      const first = spr.frames[0]!
      expect(first.rgba[3]).toBe(0)
      expect(first.rgba.some((value, index) => index % 4 === 3 && value === 255)).toBe(true)
    } finally {
      grf.close()
    }
  })
})
