import type { RgbaImage, SprFrames } from './types.ts'

const PALETTE_BYTES = 1024

/**
 * Decodes a .spr file into RGBA images.
 *
 * Layout: `SP`, version (minor byte, major byte), uint16 indexed frame count, from version 2.0 a uint16 true-colour
 * frame count, the frames, and from version 1.1 a 256-colour palette in the last 1024 bytes of the file.
 */
export function decodeSpr(file: Buffer, alternatePalette?: Buffer): SprFrames {
  if (file.toString('latin1', 0, 2) !== 'SP') throw new Error('not a SPR file')
  const version = file.readUInt8(3) * 256 + file.readUInt8(2)
  if (version < 0x100 || version > 0x201) throw new Error(`SPR version 0x${version.toString(16)} is not supported`)

  const indexedCount = file.readUInt16LE(4)
  const rgbaCount = version >= 0x200 ? file.readUInt16LE(6) : 0
  let position = version >= 0x200 ? 8 : 6

  const hasPalette = version >= 0x101
  if (hasPalette && file.length < position + PALETTE_BYTES) throw new Error('SPR file is too short for its palette')
  if (alternatePalette !== undefined && alternatePalette.length !== PALETTE_BYTES) throw new Error('SPR palette must contain exactly 1024 bytes')
  const palette = alternatePalette ?? (hasPalette ? file.subarray(file.length - PALETTE_BYTES) : grayPalette())

  const frames: RgbaImage[] = []
  for (let index = 0; index < indexedCount; index++) {
    const width = file.readUInt16LE(position)
    const height = file.readUInt16LE(position + 2)
    position += 4
    let indexes: Buffer
    if (version >= 0x201) {
      const size = file.readUInt16LE(position)
      position += 2
      indexes = unpackRuns(file.subarray(position, position + size), width * height)
      position += size
    } else {
      indexes = file.subarray(position, position + width * height)
      if (indexes.length !== width * height) throw new Error(`SPR frame ${index} is cut short`)
      position += width * height
    }
    frames.push({ width, height, rgba: applyPalette(indexes, palette), indices: Buffer.from(indexes) })
  }

  for (let index = 0; index < rgbaCount; index++) {
    const width = file.readUInt16LE(position)
    const height = file.readUInt16LE(position + 2)
    position += 4
    const size = width * height * 4
    const stored = file.subarray(position, position + size)
    if (stored.length !== size) throw new Error(`SPR true-colour frame ${index} is cut short`)
    position += size
    frames.push({ width, height, rgba: flipAbgr(stored, width, height) })
  }

  return { version, indexedCount, rgbaCount, frames, palette: Buffer.from(palette) }
}

/** Version 2.1 packs runs of palette index 0: a zero byte is followed by the length of the run. */
function unpackRuns(packed: Buffer, pixelCount: number): Buffer {
  const out = Buffer.alloc(pixelCount)
  let written = 0
  for (let read = 0; read < packed.length && written < pixelCount; read++) {
    const value = packed[read]!
    if (value !== 0) {
      out[written++] = value
      continue
    }
    // The run is already zero in `out`; a run length of 0 stands for a single zero.
    written += packed[++read] || 1
  }
  if (written < pixelCount) throw new Error(`SPR frame data ends after ${written} of ${pixelCount} pixels`)
  return out
}

/** Palette entries are R, G, B, unused. Index 0 is the transparent colour. */
function applyPalette(indexes: Buffer, palette: Buffer): Buffer {
  const rgba = Buffer.alloc(indexes.length * 4)
  for (let pixel = 0; pixel < indexes.length; pixel++) {
    const index = indexes[pixel]!
    if (index === 0) continue
    rgba[pixel * 4] = palette[index * 4]!
    rgba[pixel * 4 + 1] = palette[index * 4 + 1]!
    rgba[pixel * 4 + 2] = palette[index * 4 + 2]!
    rgba[pixel * 4 + 3] = 255
  }
  return rgba
}

/** True-colour frames are stored bottom row first, each pixel as A, B, G, R. */
function flipAbgr(stored: Buffer, width: number, height: number): Buffer {
  const rgba = Buffer.alloc(stored.length)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const from = ((height - 1 - y) * width + x) * 4
      const to = (y * width + x) * 4
      rgba[to] = stored[from + 3]!
      rgba[to + 1] = stored[from + 2]!
      rgba[to + 2] = stored[from + 1]!
      rgba[to + 3] = stored[from]!
    }
  }
  return rgba
}

/** Version 1.0 files carry no palette; the client falls back to a system one. Gray keeps them visible. */
function grayPalette(): Buffer {
  const palette = Buffer.alloc(PALETTE_BYTES)
  for (let index = 0; index < 256; index++) palette.fill(index, index * 4, index * 4 + 3)
  return palette
}
