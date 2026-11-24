import type { RgbaImage } from '../sprite/types.ts'
import type { Gnd } from './gnd.ts'

/** A rectangle of cells; `y` is the southern row, the picture's bottom. */
export interface CellArea {
  x: number
  y: number
  width: number
  height: number
}

/** One channel of an 8 × 8 lightmap blended between the four texels around (x, y), each from 0 to 7. */
function lightmapAt(lightmap: Buffer, x: number, y: number, offset: number, stride: number): number {
  const x0 = Math.min(6, Math.floor(x))
  const y0 = Math.min(6, Math.floor(y))
  const ax = x - x0
  const ay = y - y0
  const at = (tx: number, ty: number) => lightmap[offset + (ty * 8 + tx) * stride]!
  return (at(x0, y0) * (1 - ax) + at(x0 + 1, y0) * ax) * (1 - ay) + (at(x0, y0 + 1) * (1 - ax) + at(x0 + 1, y0 + 1) * ax) * ay
}

/** Colour of a cell whose texture could not be read. */
const MISSING = [96, 96, 96] as const

/**
 * Draws the ground seen straight from above: every cell's top surface, its texture stretched over the cell by the
 * corner texture coordinates and shaded by its lightmap, `pixelsPerCell` square, north at the top. Models (trees,
 * houses), water and heights are not drawn. Pure: `textureOf` hands back decoded textures.
 */
export function renderGround(gnd: Gnd, textureOf: (index: number) => RgbaImage | null, area: CellArea, pixelsPerCell: number): RgbaImage {
  const width = area.width * pixelsPerCell
  const height = area.height * pixelsPerCell
  const rgba = Buffer.alloc(width * height * 4)
  for (let row = 0; row < height; row++) {
    const cellY = area.y + area.height - 1 - Math.floor(row / pixelsPerCell)
    const t = ((row % pixelsPerCell) + 0.5) / pixelsPerCell // 0 at the cell's north edge
    for (let column = 0; column < width; column++) {
      const cellX = area.x + Math.floor(column / pixelsPerCell)
      const fx = ((column % pixelsPerCell) + 0.5) / pixelsPerCell
      const out = (row * width + column) * 4
      rgba[out + 3] = 255
      if (cellX < 0 || cellY < 0 || cellX >= gnd.width || cellY >= gnd.height) continue
      const surface = gnd.surfaces[gnd.tops[cellY * gnd.width + cellX] ?? -1]
      if (surface === undefined) continue
      const north = 1 - t
      const u = (1 - north) * (surface.u[0] + (surface.u[1] - surface.u[0]) * fx) + north * (surface.u[2] + (surface.u[3] - surface.u[2]) * fx)
      const v = (1 - north) * (surface.v[0] + (surface.v[1] - surface.v[0]) * fx) + north * (surface.v[2] + (surface.v[3] - surface.v[2]) * fx)
      const texture = textureOf(surface.texture)
      let r: number = MISSING[0], g: number = MISSING[1], b: number = MISSING[2]
      if (texture !== null && Number.isFinite(u) && Number.isFinite(v)) {
        // Textures repeat, as the client draws them.
        const tx = Math.min(texture.width - 1, Math.floor((u - Math.floor(u)) * texture.width))
        const ty = Math.min(texture.height - 1, Math.floor((v - Math.floor(v)) * texture.height))
        const at = (ty * texture.width + tx) * 4
        r = texture.rgba[at]!
        g = texture.rgba[at + 1]!
        b = texture.rgba[at + 2]!
      }
      const lightmap = gnd.lightmaps[surface.lightmap]
      if (lightmap !== undefined && lightmap.length === 256) {
        // The inner 6 × 6 texels cover the cell; the border ring repeats the neighbours, so blending between
        // texels runs smoothly across cell edges.
        const sample = (offset: number, stride: number) => lightmapAt(lightmap, 0.5 + fx * 6, 0.5 + north * 6, offset, stride)
        const bright = sample(0, 1)
        r = Math.min(255, Math.floor((r * bright) / 255 + sample(64, 3)))
        g = Math.min(255, Math.floor((g * bright) / 255 + sample(65, 3)))
        b = Math.min(255, Math.floor((b * bright) / 255 + sample(66, 3)))
      }
      rgba[out] = r
      rgba[out + 1] = g
      rgba[out + 2] = b
    }
  }
  return { width, height, rgba }
}
