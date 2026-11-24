import iconv from 'iconv-lite'

/**
 * A map's ground (.gnd): a grid of cells, each with four corner heights and up to three surfaces (top, front,
 * side). A surface names a texture, the texture coordinates of its four corners and an 8 × 8 lightmap. Layout as
 * the client reads it for versions 1.5 to 1.9 (the standard archives hold 1.7).
 */
export interface GndSurface {
  /** Texture coordinates of the corners in the order (x, y), (x + 1, y), (x, y + 1), (x + 1, y + 1). */
  u: [number, number, number, number]
  v: [number, number, number, number]
  texture: number
  lightmap: number
}

export interface Gnd {
  width: number
  height: number
  textures: string[]
  /** Each lightmap is 64 brightness bytes then 64 × 3 colour bytes, rows of 8. */
  lightmaps: Buffer[]
  surfaces: GndSurface[]
  /** The top surface of each cell, row by row from y = 0 (the map's south edge); -1 where the cell has none. */
  tops: Int32Array
}

const LIGHTMAP_BYTES = 256

export function parseGnd(file: Buffer): Gnd {
  if (file.toString('latin1', 0, 4) !== 'GRGN') throw new Error('not a GND file')
  const version = file[4]! * 256 + file[5]!
  if (version < 0x105) throw new Error(`GND version ${file[4]}.${file[5]} is not supported`)
  let at = 6
  const width = file.readUInt32LE(at)
  const height = file.readUInt32LE(at + 4)
  at += 12 // width, height, zoom
  const textureCount = file.readUInt32LE(at)
  const nameLength = file.readUInt32LE(at + 4)
  at += 8
  const textures: string[] = []
  for (let i = 0; i < textureCount; i++) {
    const raw = file.subarray(at, at + nameLength)
    const end = raw.indexOf(0)
    textures.push(iconv.decode(end < 0 ? raw : raw.subarray(0, end), 'cp949'))
    at += nameLength
  }
  const lightmapCount = file.readUInt32LE(at)
  at += 16 // count, cell width, cell height, cells per grid
  if (file.length < at + lightmapCount * LIGHTMAP_BYTES + 4) throw new Error('GND lightmaps are cut short')
  const lightmaps: Buffer[] = []
  for (let i = 0; i < lightmapCount; i++) {
    lightmaps.push(file.subarray(at, at + LIGHTMAP_BYTES))
    at += LIGHTMAP_BYTES
  }
  const surfaceCount = file.readUInt32LE(at)
  at += 4
  if (file.length < at + surfaceCount * 40) throw new Error('GND surfaces are cut short')
  const surfaces: GndSurface[] = []
  for (let i = 0; i < surfaceCount; i++) {
    const f = (k: number) => file.readFloatLE(at + k * 4)
    surfaces.push({
      u: [f(0), f(1), f(2), f(3)],
      v: [f(4), f(5), f(6), f(7)],
      texture: file.readInt16LE(at + 32),
      lightmap: file.readUInt16LE(at + 34)
    })
    at += 40
  }
  const tops = new Int32Array(width * height)
  const cellBytes = version >= 0x106 ? 28 : 22
  if (file.length < at + width * height * cellBytes) throw new Error('GND cells are cut short')
  for (let i = 0; i < width * height; i++) {
    tops[i] = version >= 0x106 ? file.readInt32LE(at + 16) : file.readInt16LE(at + 16)
    at += cellBytes
  }
  return { width, height, textures, lightmaps, surfaces, tops }
}
