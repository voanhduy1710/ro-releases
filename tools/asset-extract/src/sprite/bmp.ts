import type { RgbaImage } from './types.ts'

/**
 * Decodes an uncompressed Windows .bmp (8-bit palette, 24-bit or 32-bit), the formats the client's UI art uses.
 * Pure magenta (FF00FF) is the client's transparent colour and becomes alpha 0.
 */
export function decodeBmp(file: Buffer): RgbaImage {
  if (file.toString('latin1', 0, 2) !== 'BM') throw new Error('not a BMP file')
  const dataOffset = file.readUInt32LE(10)
  const headerSize = file.readUInt32LE(14)
  const width = file.readInt32LE(18)
  const storedHeight = file.readInt32LE(22)
  const bitsPerPixel = file.readUInt16LE(28)
  const compression = file.readUInt32LE(30)
  if (compression !== 0) throw new Error(`BMP compression ${compression} is not supported`)
  if (bitsPerPixel !== 8 && bitsPerPixel !== 24 && bitsPerPixel !== 32) {
    throw new Error(`BMP with ${bitsPerPixel} bits per pixel is not supported`)
  }

  const height = Math.abs(storedHeight)
  const bottomUp = storedHeight > 0
  const paletteOffset = 14 + headerSize
  const rowBytes = Math.ceil((width * bitsPerPixel) / 32) * 4
  if (file.length < dataOffset + rowBytes * height) throw new Error('BMP pixel data is cut short')

  const rgba = Buffer.alloc(width * height * 4)
  for (let y = 0; y < height; y++) {
    const row = dataOffset + (bottomUp ? height - 1 - y : y) * rowBytes
    for (let x = 0; x < width; x++) {
      // Both the palette and the pixels store blue, green, red.
      const from = bitsPerPixel === 8 ? paletteOffset + file[row + x]! * 4 : row + x * (bitsPerPixel / 8)
      const blue = file[from]!
      const green = file[from + 1]!
      const red = file[from + 2]!
      if (red === 255 && green === 0 && blue === 255) continue
      const to = (y * width + x) * 4
      rgba[to] = red
      rgba[to + 1] = green
      rgba[to + 2] = blue
      rgba[to + 3] = 255
    }
  }
  return { width, height, rgba }
}
