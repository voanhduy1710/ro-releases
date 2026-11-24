import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import jpeg from 'jpeg-js'
import { describe, expect, it } from 'vitest'
import { GrfSet } from '../grf/grf-set.ts'
import { archiveNames, clientAvailable, clientDir, defaultOutDir, skipMessage } from '../paths.ts'
import { BACKGROUND_CELLS, PIXELS_PER_CELL, extractBackgrounds, parseResNameTable, wantedMaps } from './extract.ts'
import { busiestWindow, parseGat } from './gat.ts'
import { parseGnd } from './gnd.ts'
import { renderGround } from './ground.ts'

const SEP = String.fromCharCode(92)

/** A version 1.7 ground of `width` × `height` cells, all with top surface 0 on texture 0, lightmap 0 at `bright`. */
function groundFile(width: number, height: number, bright = 255, textures = ['a.bmp']): Buffer {
  const parts: Buffer[] = []
  const u32 = (value: number) => {
    const b = Buffer.alloc(4)
    b.writeUInt32LE(value)
    return b
  }
  parts.push(Buffer.from('GRGN', 'latin1'), Buffer.from([1, 7]), u32(width), u32(height), Buffer.alloc(4))
  parts.push(u32(textures.length), u32(80))
  for (const name of textures) {
    const b = Buffer.alloc(80)
    b.write(name, 'latin1')
    parts.push(b)
  }
  parts.push(u32(1), u32(8), u32(8), u32(1))
  const lightmap = Buffer.alloc(256)
  lightmap.fill(bright, 0, 64)
  parts.push(lightmap)
  parts.push(u32(1))
  const surface = Buffer.alloc(40)
  ;[0, 1, 0, 1].forEach((u, i) => surface.writeFloatLE(u, i * 4))
  ;[0, 0, 1, 1].forEach((v, i) => surface.writeFloatLE(v, 16 + i * 4))
  surface.writeInt16LE(0, 32)
  surface.writeUInt16LE(0, 34)
  parts.push(surface)
  for (let i = 0; i < width * height; i++) {
    const cell = Buffer.alloc(28)
    cell.writeInt32LE(0, 16)
    cell.writeInt32LE(-1, 20)
    cell.writeInt32LE(-1, 24)
    parts.push(cell)
  }
  return Buffer.concat(parts)
}

/** A walk grid; `walk(x, y)` says which game cells can be walked. */
function gatFile(width: number, height: number, walk: (x: number, y: number) => boolean): Buffer {
  const file = Buffer.alloc(14 + width * height * 20)
  file.write('GRAT', 0, 'latin1')
  file[4] = 1
  file[5] = 2
  file.writeUInt32LE(width, 6)
  file.writeUInt32LE(height, 10)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) file.writeUInt32LE(walk(x, y) ? 0 : 1, 14 + (y * width + x) * 20 + 16)
  return file
}

/** A 2 × 2 texture: red top-left, green top-right, blue bottom-left, white bottom-right. */
const texture = {
  width: 2,
  height: 2,
  rgba: Buffer.from([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 255, 255])
}

describe('ground files (stage 6 Task 9)', () => {
  it('reads a ground: size, texture names, surfaces and each cell top', () => {
    const gnd = parseGnd(groundFile(3, 2))
    expect(gnd).toMatchObject({ width: 3, height: 2, textures: ['a.bmp'] })
    expect(gnd.surfaces[0]).toEqual({ u: [0, 1, 0, 1], v: [0, 0, 1, 1], texture: 0, lightmap: 0 })
    expect([...gnd.tops]).toEqual([0, 0, 0, 0, 0, 0])
    expect(() => parseGnd(Buffer.from('XXXX'))).toThrow('not a GND')
    expect(() => parseGnd(groundFile(3, 2).subarray(0, 300))).toThrow('lightmaps are cut short')
    expect(() => parseGnd(groundFile(3, 2).subarray(0, 400))).toThrow('surfaces are cut short')
  })

  it('draws the texture over each cell with the lightmap, north up; a cell without a top stays black', () => {
    const gnd = parseGnd(groundFile(1, 1))
    const lit = renderGround(gnd, () => texture, { x: 0, y: 0, width: 1, height: 1 }, 2)
    // v = 0 is the cell's south edge (corners 0 and 1), drawn at the bottom of the picture.
    expect([...lit.rgba]).toEqual([0, 0, 255, 255, 255, 255, 255, 255, 255, 0, 0, 255, 0, 255, 0, 255])
    const dark = renderGround(parseGnd(groundFile(1, 1, 0)), () => texture, { x: 0, y: 0, width: 1, height: 1 }, 1)
    expect([...dark.rgba]).toEqual([0, 0, 0, 255])
    const outside = renderGround(gnd, () => texture, { x: 5, y: 5, width: 1, height: 1 }, 1)
    expect([...outside.rgba]).toEqual([0, 0, 0, 255])
    const missing = renderGround(gnd, () => null, { x: 0, y: 0, width: 1, height: 1 }, 1)
    expect([...missing.rgba]).toEqual([96, 96, 96, 255])
    // Texture coordinates past 1 repeat the texture, as the client draws it; a broken one draws grey.
    const shifted = { ...gnd, surfaces: [{ ...gnd.surfaces[0]!, u: [1, 2, 1, 2] as [number, number, number, number], v: [2, 2, 3, 3] as [number, number, number, number] }] }
    expect([...renderGround(shifted, () => texture, { x: 0, y: 0, width: 1, height: 1 }, 2).rgba]).toEqual([...lit.rgba])
    const broken = { ...gnd, surfaces: [{ ...gnd.surfaces[0]!, u: [Number.NaN, 1, 0, 1] as [number, number, number, number] }] }
    expect([...renderGround(broken, () => texture, { x: 0, y: 0, width: 1, height: 1 }, 1).rgba]).toEqual([96, 96, 96, 255])
  })

  it('reads the walk grid as rAthena does: 0, 2, 3, 4 and 6 walk; 1 and 5 do not', () => {
    const file = gatFile(7, 1, () => true)
    ;[0, 1, 2, 3, 4, 5, 6].forEach((type, x) => file.writeUInt32LE(type, 14 + x * 20 + 16))
    expect([...parseGat(file).walkable]).toEqual([1, 0, 1, 1, 1, 0, 1])
    expect(() => parseGat(Buffer.from('GRGN'))).toThrow('not a GAT')
  })

  it('cuts the backdrop where the most cells can be walked, the middle on a tie', () => {
    // Ground 10 × 10 (game 20 × 20); only the game cells in the north-east corner can be walked.
    const corner = parseGat(gatFile(20, 20, (x, y) => x >= 14 && y >= 16))
    expect(busiestWindow(corner, 10, 10, 4, 3)).toEqual({ x: 6, y: 7, width: 4, height: 3 })
    const open = parseGat(gatFile(20, 20, () => true))
    expect(busiestWindow(open, 10, 10, 4, 4)).toEqual({ x: 3, y: 3, width: 4, height: 4 })
    // A ground smaller than the window: the whole ground.
    expect(busiestWindow(open, 3, 3, 4, 4)).toEqual({ x: 0, y: 0, width: 3, height: 3 })
  })

  it('reads the client alias table, skipping comments and odd lines', () => {
    const table = parseResNameTable('// note\r\npvp_n_8-1.gnd#prt_maze02.gnd#\nQUE_SIGN02.GAT#nif_fild02.gat#\nbroken\n')
    expect([...table]).toEqual([
      ['pvp_n_8-1.gnd', 'prt_maze02.gnd'],
      ['que_sign02.gat', 'nif_fild02.gat']
    ])
  })

  it('every wanted map ends up drawn or in the gaps; aliases are followed', () => {
    const files = new Map<string, Buffer>([
      [`data${SEP}resnametable.txt`, Buffer.from('alias_map.gnd#real_map.gnd#\nalias_map.gat#real_map.gat#\n')],
      [`data${SEP}real_map.gnd`, groundFile(30, 30)],
      [`data${SEP}real_map.gat`, gatFile(60, 60, () => true)],
      [`data${SEP}broken.gnd`, Buffer.from('nope')],
      [`data${SEP}broken.gat`, gatFile(2, 2, () => true)],
      [`data${SEP}texture${SEP}a.bmp`, Buffer.from('not a bitmap')]
    ])
    const grf = { has: (name: string) => files.has(name), read: (name: string) => files.get(name)! } as unknown as GrfSet
    const outDir = mkdtempSync(join(tmpdir(), 'ro-backgrounds-'))
    try {
      const maps = ['alias_map', 'broken', 'missing_map']
      const result = extractBackgrounds({ grf, outDir }, maps)
      const manifest = result.manifest as Record<string, { file: string; width: number; height: number }>
      expect(Object.keys(manifest)).toEqual(['alias_map'])
      expect(result.report.gaps.map((gap) => gap.name)).toEqual(['broken', 'missing_map'])
      for (const map of maps) expect(map in manifest || result.report.gaps.some((gap) => gap.name === map)).toBe(true)
      expect(result.report.warnings).toEqual(['texture a.bmp could not be read; its cells are drawn grey'])
      const picture = jpeg.decode(readFileSync(join(outDir, manifest.alias_map!.file)))
      expect([picture.width, picture.height]).toEqual([BACKGROUND_CELLS.width * PIXELS_PER_CELL, BACKGROUND_CELLS.height * PIXELS_PER_CELL])
    } finally {
      rmSync(outDir, { recursive: true, force: true })
    }
  })

  it('the extracted manifest covers every map with spawns, drawn or listed as a gap', () => {
    const manifestPath = join(defaultOutDir, 'manifest.json')
    const reportPath = join(defaultOutDir, 'gap-report.json')
    if (!existsSync(manifestPath) || !existsSync(reportPath)) return
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as { backgrounds?: Record<string, unknown> }
    const report = JSON.parse(readFileSync(reportPath, 'utf8')) as { backgrounds?: { gaps: { name: string }[] } }
    if (manifest.backgrounds === undefined || report.backgrounds === undefined) return
    const gaps = new Set(report.backgrounds.gaps.map((gap) => gap.name))
    const uncovered = wantedMaps().filter((map) => !(map in manifest.backgrounds!) && !gaps.has(map))
    expect(uncovered).toEqual([])
  })

  it.skipIf(!clientAvailable)('draws the three spike maps and an alias map from the real client', () => {
    const grf = GrfSet.open(clientDir, archiveNames)
    const outDir = mkdtempSync(join(tmpdir(), 'ro-backgrounds-client-'))
    try {
      const result = extractBackgrounds({ grf, outDir }, ['prt_fild08', 'pay_dun00', 'gl_knt02', 'pvp_n_8-1'])
      expect(result.report.gaps).toEqual([])
      expect(result.report.found).toBe(4)
    } finally {
      grf.close()
      rmSync(outDir, { recursive: true, force: true })
    }
  }, 120_000)
  if (!clientAvailable) it.skip(skipMessage, () => {})
})
