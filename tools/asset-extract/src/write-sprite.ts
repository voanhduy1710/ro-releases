import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { GrfSet } from './grf/grf-set.ts'
import type { ClientNames } from './names.ts'
import { decodeAct } from './sprite/act.ts'
import { ALL_DIRECTIONS, buildSheet, type SpriteKind } from './sprite/sheet.ts'
import { decodeSpr } from './sprite/spr.ts'
import { formatVersion } from './manifest.ts'

/** What every extraction command needs. */
export interface ExtractContext {
  grf: GrfSet
  names: ClientNames
  outDir: string
  /** `needed`: only the facings the fight screen draws. `all`: all eight. */
  directions: 'needed' | 'all'
}

/**
 * Facings kept by default. The fight screen shows monsters at the top looking down at the party and the party
 * below looking up at them. Monster files hold only two views and their mirrors (direction 0 = 1, 6 = 7), so 0 and
 * 7 give "down-left" and "down-right". Players have a real back view (4) with 3 and 5 beside it; 0 is kept for
 * screens that show a character from the front. Directions 2/6 are retained for side-facing walks and returns.
 */
const NEEDED_DIRECTIONS: Record<SpriteKind, readonly number[]> = {
  monster: [0, 2, 6, 7],
  body: [0, 2, 3, 4, 5, 6],
  head: [0, 2, 3, 4, 5, 6]
}

/** Sheets taller than this may not load as one texture on a phone. */
const MAX_TEXTURE_SIDE = 4096

export interface WrittenSprite {
  /** Paths relative to the output folder, with forward slashes. */
  json: string
  image: string
  versions: string[]
  warnings: string[]
}

/** Reads `<path>.spr` and `<path>.act` from the archives and writes `<folder>/<name>.png` and `.json`. */
export function writeSprite(
  context: ExtractContext,
  path: string,
  kind: SpriteKind,
  folder: string,
  name: string
): WrittenSprite {
  const spr = decodeSpr(context.grf.read(`${path}.spr`))
  const act = decodeAct(context.grf.read(`${path}.act`))
  const directions = context.directions === 'all' ? ALL_DIRECTIONS : NEEDED_DIRECTIONS[kind]
  const sheet = buildSheet(name, kind, spr, act, directions)

  mkdirSync(join(context.outDir, folder), { recursive: true })
  writeFileSync(join(context.outDir, folder, `${name}.png`), sheet.png)
  if (sheet.indexPng !== undefined) writeFileSync(join(context.outDir, folder, `${name}.indices.png`), sheet.indexPng)
  if(sheet.basePalette!==undefined&&sheet.json.indexed!==undefined){
    mkdirSync(join(context.outDir,'palettes'),{recursive:true})
    writeFileSync(join(context.outDir,sheet.json.indexed.palette),sheet.basePalette)
  }
  writeFileSync(join(context.outDir, folder, `${name}.json`), JSON.stringify(sheet.json))

  const warnings: string[] = []
  if (sheet.brokenLayers > 0) {
    warnings.push(`${name}: ${sheet.brokenLayers} layers point at frames the sprite file does not have; left out`)
  }
  if (sheet.json.width > MAX_TEXTURE_SIDE || sheet.json.height > MAX_TEXTURE_SIDE) {
    warnings.push(`${name}: sheet is ${sheet.json.width}×${sheet.json.height}, larger than ${MAX_TEXTURE_SIDE}`)
  }
  if (sheet.json.sprites.length === 0) warnings.push(`${name}: no frames in the kept directions`)
  return {
    json: `${folder}/${name}.json`,
    image: `${folder}/${name}.png`,
    versions: [formatVersion('SPR', spr.version), formatVersion('ACT', act.version)],
    warnings
  }
}

/** Adds one to each named counter. */
export function tally(counts: Record<string, number>, keys: readonly string[]): void {
  for (const key of keys) counts[key] = (counts[key] ?? 0) + 1
}
