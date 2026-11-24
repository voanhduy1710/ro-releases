import { mkdirSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { normalizeName } from './grf/grf-archive.ts'
import { coverage, type Gap, type SectionResult } from './manifest.ts'
import { JOBS, SAME_LOOK } from './players.ts'

export type PaletteTarget = { kind: 'body' | 'head'; target: string; color: number }
export type PaletteEntry = { file: string; source: string; archive: string }
export type PaletteManifest = {
  bodies: Record<string, Record<string, PaletteEntry>>
  heads: Record<string, Record<string, PaletteEntry>>
  aliases: Record<string, string>
}

/** Client files are 256 R,G,B,unused entries; never guess how to trim a malformed/custom palette. */
export function decodePalette(raw: Buffer): Buffer {
  if (raw.length !== 1024) throw new Error(`palette must contain exactly 1024 bytes, got ${raw.length}`)
  return Buffer.from(raw)
}

/** Match the client's actual filenames, not approximate RGB colors or guessed numeric job ids. */
export function paletteTarget(path: string): PaletteTarget | null {
  const match = /^data\\palette\\(몸|머리)\\([^\\]+)_(남|여)_(\d+)\.pal$/.exec(normalizeName(path))
  if (!match) return null
  const color = Number(match[4])
  if (!Number.isSafeInteger(color)) return null
  const gender = match[3] === '남' ? 'm' : 'f'
  if (match[1] === '머리') {
    const style = /^머리([1-9]\d*)$/.exec(match[2]!)
    if (!style || !Number.isSafeInteger(Number(style[1]))) return null
    return { kind: 'head', target: `head_${Number(style[1])}_${gender}`, color }
  }
  const job = JOBS.find((job) => (job.palette ?? job.sprite) === match[2] && (job.only === undefined || job.only === gender))
  return job ? { kind: 'body', target: `${job.name}_${gender}`, color } : null
}

/** Small raw .pal files plus a provenance manifest; unsupported jobs/costumes are outside this game's roster. */
export function extractPalettes(context: {outDir:string;grf:{list():string[];read(name:string):Buffer;source(name:string):{path:string}|undefined}}): SectionResult {
  const started = Date.now()
  const manifest: PaletteManifest = { bodies: {}, heads: {}, aliases: {} }
  const gaps: Gap[] = []
  let wanted = 0
  let found = 0
  mkdirSync(join(context.outDir, 'palettes'), { recursive: true })
  for (const source of context.grf.list().sort()) {
    const target = paletteTarget(source)
    if (target === null) continue
    wanted++
    try {
      const raw = decodePalette(context.grf.read(source))
      const file = `palettes/${target.kind}_${target.target}_${target.color}.pal`
      writeFileSync(join(context.outDir, file), raw)
      const entries = target.kind === 'body' ? manifest.bodies : manifest.heads
      const colors = entries[target.target] ??= {}
      colors[target.color] = { file, source, archive: basename(context.grf.source(source)!.path) }
      found++
    } catch (error) {
      gaps.push({ name: source, reason: `palette could not be decoded: ${(error as Error).message}` })
    }
  }
  for (const [alias, body] of Object.entries(SAME_LOOK)) {
    for (const gender of ['m', 'f']) {
      if (manifest.bodies[`${body}_${gender}`] !== undefined) manifest.aliases[`${alias}_${gender}`] = `${body}_${gender}`
    }
  }
  return {
    manifest,
    report: { wantedFrom: 'client palette filenames for supported jobs and head styles', wanted, found,
      coverage: coverage(found, wanted), seconds: (Date.now() - started) / 1000, gaps, warnings: [], versions: {} }
  }
}
