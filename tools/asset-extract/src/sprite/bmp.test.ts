import { describe, expect, it } from 'vitest'
import { decodeBmp } from './bmp.ts'

function header(width: number, height: number, bitsPerPixel: number, dataOffset: number, dataSize: number): Buffer {
  const buffer = Buffer.alloc(54)
  buffer.write('BM')
  buffer.writeUInt32LE(dataOffset + dataSize, 2)
  buffer.writeUInt32LE(dataOffset, 10)
  buffer.writeUInt32LE(40, 14)
  buffer.writeInt32LE(width, 18)
  buffer.writeInt32LE(height, 22)
  buffer.writeUInt16LE(1, 26)
  buffer.writeUInt16LE(bitsPerPixel, 28)
  return buffer
}

describe('decodeBmp', () => {
  it('reads a 24-bit image bottom-up, in blue-green-red order, with magenta as transparent', () => {
    // 2×2, rows padded to 4 bytes. Stored bottom row first.
    const bottom = [0, 0, 255, /* red */ 255, 0, 255, /* magenta */ 0, 0]
    const top = [255, 0, 0, /* blue */ 10, 20, 30, 0, 0]
    const file = Buffer.concat([header(2, 2, 24, 54, 16), Buffer.from([...bottom, ...top])])
    const image = decodeBmp(file)
    expect([image.width, image.height]).toEqual([2, 2])
    expect([...image.rgba]).toEqual([
      ...[0, 0, 255, 255], ...[30, 20, 10, 255],
      ...[255, 0, 0, 255], ...[0, 0, 0, 0]
    ])
  })

  it('reads an 8-bit image through its palette', () => {
    const palette = Buffer.alloc(1024)
    palette.set([255, 0, 255, 0], 0) // entry 0: magenta
    palette.set([1, 2, 3, 0], 4) // entry 1: blue 1, green 2, red 3
    const file = Buffer.concat([header(1, 2, 8, 54 + 1024, 8), palette, Buffer.from([1, 0, 0, 0, 0, 0, 0, 0])])
    expect([...decodeBmp(file).rgba]).toEqual([0, 0, 0, 0, 3, 2, 1, 255])
  })

  it('rejects other files', () => {
    expect(() => decodeBmp(Buffer.from('PNG and so on, long enough to hold a header'.padEnd(60)))).toThrow(/not a BMP/)
  })
})
