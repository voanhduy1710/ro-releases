import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import jpeg from 'jpeg-js'
import type { GrfSet } from '../grf/grf-set.ts'
import { coverage, type Gap, type SectionResult } from '../manifest.ts'
import { gameDataDir } from '../paths.ts'
import { decodeBmp } from '../sprite/bmp.ts'
import type { RgbaImage } from '../sprite/types.ts'
import { busiestWindow, parseGat } from './gat.ts'
import { parseGnd } from './gnd.ts'
import { renderGround } from './ground.ts'

/** Backdrop size in ground cells and pixels per cell: 480 × 336, about the fight scene's shape (stage 6 Task 9). */
export const BACKGROUND_CELLS = { width: 20, height: 14 } as const
export const PIXELS_PER_CELL = 24
const JPEG_QUALITY = 80

const SEP = String.fromCharCode(92)

export interface BackgroundEntry {
  file: string
  width: number
  height: number
}

/**
 * The client's `data\resnametable.txt`: lines `alias#real#` that let one map file stand for another (for example
 * `pvp_n_8-1.gnd#prt_maze02.gnd#`). Keys and values are lower case; comments and odd lines are skipped.
 */
export function parseResNameTable(text: string): Map<string, string> {
  const table = new Map<string, string>()
  for (const line of text.split(/\r?\n/)) {
    const [alias, real] = line.split('#')
    if (alias === undefined || real === undefined || alias.startsWith('//') || alias.trim() === '' || real.trim() === '') continue
    table.set(alias.trim().toLowerCase(), real.trim().toLowerCase())
  }
  return table
}

/** Every map some monster spawns on (`spawns.json`), sorted; empty when the game data was not imported. */
export function wantedMaps(): string[] {
  const path = join(gameDataDir, 'spawns.json')
  if (!existsSync(path)) return []
  const spawns = JSON.parse(readFileSync(path, 'utf8')) as { map: string }[]
  return [...new Set(spawns.map((spawn) => spawn.map))].sort()
}

/**
 * Draws a fight backdrop for every map in `maps`: the map's ground seen from above (method (a) of the Task 9
 * spike), cut to the window with the most walkable cells, written as `backgrounds/<map>.jpg`. A map whose ground
 * file is missing or unreadable is a gap; the app then draws its plain colour.
 */
export function extractBackgrounds(context: { grf: GrfSet; outDir: string }, maps: readonly string[] = wantedMaps()): SectionResult {
  const started = performance.now()
  const manifest: Record<string, BackgroundEntry> = {}
  const gaps: Gap[] = []
  const warnings: string[] = []
  const textures = new Map<string, RgbaImage | null>()
  const texture = (name: string): RgbaImage | null => {
    if (!textures.has(name)) {
      let image: RgbaImage | null = null
      try {
        image = decodeBmp(context.grf.read(`data${SEP}texture${SEP}${name}`))
      } catch {
        warnings.push(`texture ${name} could not be read; its cells are drawn grey`)
      }
      textures.set(name, image)
    }
    return textures.get(name) ?? null
  }
  const aliasesFile = `data${SEP}resnametable.txt`
  const aliases = context.grf.has(aliasesFile) ? parseResNameTable(context.grf.read(aliasesFile).toString('latin1')) : new Map<string, string>()
  const fileOf = (name: string) => `data${SEP}${aliases.get(name.toLowerCase()) ?? name}`
  for (const map of maps) {
    const gndName = fileOf(`${map}.gnd`)
    const gatName = fileOf(`${map}.gat`)
    if (!context.grf.has(gndName) || !context.grf.has(gatName)) {
      gaps.push({ name: map, reason: 'no .gnd or .gat file in the archives' })
      continue
    }
    try {
      const gnd = parseGnd(context.grf.read(gndName))
      const gat = parseGat(context.grf.read(gatName))
      if (gat.width !== gnd.width * 2 || gat.height !== gnd.height * 2) {
        warnings.push(`${map}: walk grid ${gat.width} × ${gat.height} is not twice the ground ${gnd.width} × ${gnd.height}`)
      }
      // A ground smaller than the backdrop gives a smaller picture; the scene stretches it to fill.
      const area = busiestWindow(gat, gnd.width, gnd.height, BACKGROUND_CELLS.width, BACKGROUND_CELLS.height)
      const image = renderGround(gnd, (index) => texture(gnd.textures[index] ?? ''), area, PIXELS_PER_CELL)
      const file = `backgrounds/${map}.jpg`
      const target = join(context.outDir, file)
      mkdirSync(dirname(target), { recursive: true })
      writeFileSync(target, jpeg.encode({ data: image.rgba, width: image.width, height: image.height }, JPEG_QUALITY).data)
      manifest[map] = { file, width: image.width, height: image.height }
    } catch (error) {
      gaps.push({ name: map, reason: `ground could not be drawn: ${(error as Error).message}` })
    }
  }
  const found = Object.keys(manifest).length
  return {
    manifest,
    report: {
      wantedFrom: 'packages/game-data/data/spawns.json (maps with spawns)',
      wanted: maps.length,
      found,
      coverage: coverage(found, maps.length),
      seconds: (performance.now() - started) / 1000,
      gaps,
      warnings: [...new Set(warnings)],
      versions: {}
    }
  }
}
