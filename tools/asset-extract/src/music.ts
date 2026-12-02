import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import type { GrfSet } from './grf/grf-set.ts'
import { coverage, type Gap, type SectionResult } from './manifest.ts'
import { clientDir, gameDataDir } from './paths.ts'

/**
 * Background music (owner 2026-12-02: "Yes, add music"). The client keeps its music as plain mp3 files in its
 * `BGM` folder, outside the archives, and picks one per map from `data\mp3NameTable.txt` (in the archives): lines
 * `prontera.rsw#bgm\\08.mp3#`. The login screen's track is not in the table: the client exe names it
 * itself (`bgm\01.mp3` is the only track name in Ragexe.exe, RagexeRE.exe and Trinity2.0.exe).
 *
 * Only the tracks of maps the game has are kept and re-encoded to Opus in Ogg (plays on Android, Electron and
 * the web) at a low bit rate, into `music/<track>.ogg` of assets-out (git-ignored). Nothing from the client is
 * committed. Missing music is never an error: the app then plays nothing.
 */
export const NAME_TABLE = 'data\\mp3NameTable.txt'
export const LOGIN_TRACK = '01'
export const DEFAULT_MUSIC_KBPS = 32
/** Constrained VBR keeps each file near the bit rate (plain VBR ran about 25% over on this music). */
const CODEC = 'opus-cvbr'

/** The map-to-track table: map name (lower case, no `.rsw`) to track name (lower case, no folder or `.mp3`). */
export function parseMp3NameTable(text: string): Map<string, string> {
  const table = new Map<string, string>()
  for (const line of text.split(/\r?\n/)) {
    const match = /^\s*([^#/\s][^#]*?)\.rsw#bgm\\{1,2}([^#\\]+?)\.mp3#/i.exec(line)
    if (match === null) continue
    table.set(match[1]!.trim().toLowerCase(), match[2]!.trim().toLowerCase())
  }
  return table
}

/**
 * The Novice Training Grounds: `new_1-1` (home) to `new_1-4` (the way out), the start of the game
 * (packages/game-core/src/world/training-ground.ts).
 */
const TRAINING_GROUNDS = ['new_1-1', 'new_1-2', 'new_1-3', 'new_1-4']
/** Towns without the reference's `town` flag (packages/game-core/src/world/town.ts, TOWNS_WITHOUT_FLAG). */
const TOWNS_WITHOUT_FLAG = ['morocc', 'moscovia']

/**
 * Maps a party can stand on: every map with monsters (fields, dungeons, boss maps; `spawns.json`), every town
 * (`maps.json` `town` flag, plus the unflagged ones) and the training grounds. Empty without the game data.
 */
export function wantedMusicMaps(dataDir: string = gameDataDir): string[] {
  const spawnsPath = join(dataDir, 'spawns.json')
  const mapsPath = join(dataDir, 'maps.json')
  if (!existsSync(spawnsPath) || !existsSync(mapsPath)) return []
  const spawns = JSON.parse(readFileSync(spawnsPath, 'utf8')) as { map: string }[]
  const maps = JSON.parse(readFileSync(mapsPath, 'utf8')) as { name: string; flags: string[] }[]
  const towns = maps.filter((map) => map.flags.includes('town')).map((map) => map.name)
  return [...new Set([...spawns.map((spawn) => spawn.map), ...towns, ...TOWNS_WITHOUT_FLAG, ...TRAINING_GROUNDS])].sort()
}

export interface MusicPlan {
  /** Tracks to keep, sorted; the login track first is not implied, it is simply in the list. */
  tracks: string[]
  /** Wanted map to its track. */
  maps: Record<string, string>
  /** Wanted maps the table has no line for. */
  unlisted: string[]
}

/** Which tracks the game needs: the login track and the track of each wanted map the table lists. */
export function planMusic(table: ReadonlyMap<string, string>, wanted: readonly string[], login: string = LOGIN_TRACK): MusicPlan {
  const maps: Record<string, string> = {}
  const unlisted: string[] = []
  const tracks = new Set<string>([login])
  for (const map of wanted) {
    const track = table.get(map.toLowerCase())
    if (track === undefined) unlisted.push(map)
    else {
      maps[map] = track
      tracks.add(track)
    }
  }
  return { tracks: [...tracks].sort(), maps, unlisted }
}

export interface MusicTrackEntry {
  file: string
  bytes: number
  sourceBytes: number
}

export interface MusicManifest {
  table: string | null
  tableArchive: string | null
  folder: string
  codec: string
  bitrateKbps: number
  login: string | null
  tracks: Record<string, MusicTrackEntry>
  maps: Record<string, string>
  sourceBytes: number
  bytes: number
}

/** The ffmpeg to use: `FFMPEG_PATH`, else `ffmpeg` on the PATH; null when neither runs. */
export function findFfmpeg(env: NodeJS.ProcessEnv = process.env): string | null {
  for (const candidate of [env['FFMPEG_PATH'], 'ffmpeg']) {
    if (candidate === undefined || candidate === '') continue
    const probe = spawnSync(candidate, ['-hide_banner', '-version'], { encoding: 'utf8' })
    if (probe.status === 0) return candidate
  }
  return null
}

export interface MusicOptions {
  grf: GrfSet
  outDir: string
  /** The client's music folder; default `RO_BGM_DIR`, else `<RO_CLIENT_DIR>/BGM`. */
  folder?: string
  kbps?: number
  wanted?: readonly string[]
  ffmpeg?: string | null
  /** Earlier manifest section, so unchanged tracks are not encoded again. */
  previous?: Partial<MusicManifest> | undefined
}

export function extractMusic(options: MusicOptions): SectionResult {
  const started = performance.now()
  const folder = options.folder ?? process.env['RO_BGM_DIR'] ?? join(clientDir, 'BGM')
  const kbps = options.kbps ?? DEFAULT_MUSIC_KBPS
  const wanted = options.wanted ?? wantedMusicMaps()
  const gaps: Gap[] = []
  const warnings: string[] = []
  const tableArchive = options.grf.source(NAME_TABLE)
  const table = tableArchive ? parseMp3NameTable(options.grf.read(NAME_TABLE).toString('latin1')) : new Map<string, string>()
  if (!tableArchive) warnings.push(`${NAME_TABLE} is not in the archives: no map has music`)
  const plan = planMusic(table, wanted)
  for (const map of plan.unlisted) gaps.push({ name: map, reason: 'no line in mp3NameTable.txt' })

  const ffmpeg = options.ffmpeg === undefined ? findFfmpeg() : options.ffmpeg
  if (ffmpeg === null) warnings.push('ffmpeg not found (set FFMPEG_PATH or put ffmpeg on the PATH): no music encoded')
  if (!existsSync(folder)) warnings.push(`music folder ${folder} not found (set RO_BGM_DIR): no music encoded`)

  const previous = options.previous
  const sameSettings = previous?.bitrateKbps === kbps && previous.codec === CODEC
  const tracks: Record<string, MusicTrackEntry> = {}
  if (ffmpeg !== null && existsSync(folder)) {
    mkdirSync(join(options.outDir, 'music'), { recursive: true })
    for (const track of plan.tracks) {
      const source = join(folder, `${track}.mp3`)
      if (!existsSync(source)) {
        gaps.push({ name: `${track}.mp3`, reason: `not in ${folder}` })
        continue
      }
      const file = `music/${track}.ogg`
      const target = join(options.outDir, file)
      const sourceStat = statSync(source)
      const fresh = sameSettings && existsSync(target) && statSync(target).mtimeMs >= sourceStat.mtimeMs && previous?.tracks?.[track]?.sourceBytes === sourceStat.size
      if (!fresh) {
        const result = spawnSync(
          ffmpeg,
          ['-hide_banner', '-v', 'error', '-y', '-i', source, '-vn', '-map_metadata', '-1', '-ac', '2', '-c:a', 'libopus', '-b:a', `${kbps}k`, '-vbr', 'constrained', '-application', 'audio', target],
          { encoding: 'utf8' }
        )
        if (result.status !== 0) {
          gaps.push({ name: `${track}.mp3`, reason: `ffmpeg failed: ${(result.stderr ?? '').trim().split(/\r?\n/).at(-1) ?? result.status}` })
          continue
        }
      }
      tracks[track] = { file, bytes: statSync(target).size, sourceBytes: sourceStat.size }
    }
  }

  // Only maps whose track exists are listed, so the app never asks for a file it lacks.
  const maps = Object.fromEntries(Object.entries(plan.maps).filter(([, track]) => track in tracks))
  const kept = Object.values(tracks)
  const manifest: MusicManifest = {
    table: tableArchive ? NAME_TABLE : null,
    tableArchive: tableArchive ? (tableArchive.path.split(/[\\/]/).at(-1) ?? null) : null,
    folder,
    codec: CODEC,
    bitrateKbps: kbps,
    login: LOGIN_TRACK in tracks ? LOGIN_TRACK : null,
    tracks,
    maps,
    sourceBytes: kept.reduce((sum, entry) => sum + entry.sourceBytes, 0),
    bytes: kept.reduce((sum, entry) => sum + entry.bytes, 0)
  }
  const found = Object.keys(maps).length
  return {
    manifest,
    report: {
      wantedFrom: 'packages/game-data/data spawns.json + maps.json towns + training grounds; data\\mp3NameTable.txt',
      wanted: wanted.length,
      found,
      coverage: coverage(found, wanted.length),
      seconds: (performance.now() - started) / 1000,
      gaps,
      warnings,
      versions: {}
    }
  }
}
