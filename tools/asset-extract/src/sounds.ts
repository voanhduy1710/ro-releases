import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import type { GrfSet } from './grf/grf-set.ts'
import { coverage, type Gap, type SectionResult } from './manifest.ts'
import { findFfmpeg } from './music.ts'

/**
 * Sound cues (UX overhaul Task 8.3; owner: "sound cues for level up, card drop, wipe and job change come from the
 * RO client"). Each cue is one effect wav from the client's `data\wav\` folder (in the archives), re-encoded like
 * the music (ffmpeg libopus, Opus in Ogg) into `sounds/<cue>.ogg` of assets-out (git-ignored). Nothing from the
 * client is committed. A missing wav or a failed encode is a gap, never an error: the app then plays nothing
 * for that cue.
 */
export type CueName = 'levelUp' | 'cardDrop' | 'wipe' | 'jobDone'

/**
 * The client wav of each cue, under `data\wav\`. Picked by name from the archive listing (2282 wavs):
 * - levelUp: `levelup.wav` (1.9 s), the client's own base level up sound, played with the angel effect.
 * - cardDrop: `effect\itempokjuk.wav` (0.7 s), "item fireworks" (아이템폭죽): the client has no card-get sound,
 *   and this short sparkle is its sound for a special item; `effect\st_mvp.wav` (4.2 s) was too long to repeat.
 * - wipe: `die_male.wav` (0.5 s), the player character's death cry (the party falls).
 * - jobDone: `effect\st_job_level_up.wav` (1.8 s), the client's job level up fanfare; it differs from levelUp,
 *   where `effect\ef_angel.wav` (3.9 s) would sound like a second level up.
 */
export const CUE_SOURCES: Readonly<Record<CueName, string>> = {
  levelUp: 'levelup.wav',
  cardDrop: 'effect\\itempokjuk.wav',
  wipe: 'die_male.wav',
  jobDone: 'effect\\st_job_level_up.wav'
}

export const DEFAULT_SOUND_KBPS = 32
const CODEC = 'opus-cvbr'

export interface SoundPlanEntry {
  cue: CueName
  /** Path in the archives. */
  source: string
  /** Path in assets-out. */
  file: string
}

/** Every cue with its archive path and output file. */
export function planSounds(sources: Readonly<Record<CueName, string>> = CUE_SOURCES): SoundPlanEntry[] {
  return (Object.keys(sources) as CueName[]).map((cue) => ({ cue, source: `data\\wav\\${sources[cue]}`, file: `sounds/${cue}.ogg` }))
}

export interface SoundEntry {
  source: string
  bytes: number
  sourceBytes: number
}

export interface SoundsManifest {
  codec: string
  bitrateKbps: number
  /** Cue to its file in assets-out; only cues whose file was written. */
  cues: Partial<Record<CueName, string>>
  entries: Partial<Record<CueName, SoundEntry>>
  sourceBytes: number
  bytes: number
}

export interface SoundsOptions {
  grf: GrfSet
  outDir: string
  kbps?: number
  ffmpeg?: string | null
  /** Earlier manifest section, so unchanged cues are not encoded again. */
  previous?: Partial<SoundsManifest> | undefined
}

export function extractSounds(options: SoundsOptions): SectionResult {
  const started = performance.now()
  const kbps = options.kbps ?? DEFAULT_SOUND_KBPS
  const plan = planSounds()
  const gaps: Gap[] = []
  const warnings: string[] = []
  const ffmpeg = options.ffmpeg === undefined ? findFfmpeg() : options.ffmpeg
  if (ffmpeg === null) warnings.push('ffmpeg not found (set FFMPEG_PATH or put ffmpeg on the PATH): no sounds encoded')

  const previous = options.previous
  const sameSettings = previous?.bitrateKbps === kbps && previous.codec === CODEC
  const cues: Partial<Record<CueName, string>> = {}
  const entries: Partial<Record<CueName, SoundEntry>> = {}
  if (ffmpeg !== null) {
    mkdirSync(join(options.outDir, 'sounds'), { recursive: true })
    for (const { cue, source, file } of plan) {
      let wav: Buffer
      try {
        wav = options.grf.read(source)
      } catch (error) {
        gaps.push({ name: cue, reason: `${source}: ${error instanceof Error ? error.message : String(error)}` })
        continue
      }
      const target = join(options.outDir, file)
      const fresh = sameSettings && existsSync(target) && previous?.entries?.[cue]?.source === source && previous.entries[cue]?.sourceBytes === wav.length
      if (!fresh) {
        const result = spawnSync(
          ffmpeg,
          ['-hide_banner', '-v', 'error', '-y', '-i', 'pipe:0', '-vn', '-map_metadata', '-1', '-c:a', 'libopus', '-b:a', `${kbps}k`, '-vbr', 'constrained', '-application', 'audio', target],
          { input: wav, encoding: 'utf8' }
        )
        if (result.status !== 0) {
          gaps.push({ name: cue, reason: `${source}: ffmpeg failed: ${(result.stderr ?? '').trim().split(/\r?\n/).at(-1) ?? result.status}` })
          continue
        }
      }
      cues[cue] = file
      entries[cue] = { source, bytes: statSync(target).size, sourceBytes: wav.length }
    }
  }

  const kept = Object.values(entries)
  const manifest: SoundsManifest = {
    codec: CODEC,
    bitrateKbps: kbps,
    cues,
    entries,
    sourceBytes: kept.reduce((sum, entry) => sum + entry.sourceBytes, 0),
    bytes: kept.reduce((sum, entry) => sum + entry.bytes, 0)
  }
  const found = kept.length
  return {
    manifest,
    report: {
      wantedFrom: 'tools/asset-extract/src/sounds.ts CUE_SOURCES (client data\\wav\\)',
      wanted: plan.length,
      found,
      coverage: coverage(found, plan.length),
      seconds: (performance.now() - started) / 1000,
      gaps,
      warnings,
      versions: {}
    }
  }
}
