import { GrfSet } from './grf/grf-set.ts'
import { extractItems } from './items.ts'
import { writeSection, type SectionName, type SectionResult } from './manifest.ts'
import { extractMonsters } from './monsters.ts'
import { ClientNames } from './names.ts'
import { archiveNames, clientAvailable, clientDir, defaultOutDir } from './paths.ts'
import { extractPlayers } from './players.ts'
import { extractUi } from './ui.ts'
import { extractPalettes } from './palettes.ts'
import { extractBackgrounds } from './backgrounds/extract.ts'
import { extractTables } from './tables.ts'
import { extractMusic, type MusicManifest } from './music.ts'
import { extractMinimaps } from './minimaps.ts'
import { extractSounds, type SoundsManifest } from './sounds.ts'
import type { ExtractContext } from './write-sprite.ts'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const USAGE = `Usage: pnpm assets:extract <monsters|items|players|ui|palettes|backgrounds|tables|music|minimaps|sounds|all> [options]

  --names a,b,c      with monsters, items or backgrounds: extract only these (internal names; for items also ids;
                     for backgrounds map names)
  --out <folder>     where to write (default: assets-out in the repo root)
  --directions all   keep all eight facings instead of only the ones the fight screen draws
  --fallback none    use standard archives only (default: optional Trinity.grf after standard archives)
  --palette-archives none  omit optional pal.grf and hair-dyes.grf (default: all; palette extraction only)
  --kbps <n>         music and sounds only: Opus bit rate (default 32)

The client folder is read from RO_CLIENT_DIR (default F:/ro-client) and is never written to. Music reads the
client's mp3 files from RO_BGM_DIR (default <RO_CLIENT_DIR>/BGM) and needs ffmpeg (FFMPEG_PATH or the PATH).
Sounds re-encode four effect wavs from the archives' data\wav\ folder, also with ffmpeg.`

const SECTIONS: readonly SectionName[] = ['monsters', 'items', 'players', 'ui', 'palettes', 'backgrounds', 'tables', 'music', 'minimaps', 'sounds']

/**
 * Runs the command line and returns the process exit code. Missing art is not an error: it is listed in
 * gap-report.json and the exit code stays 0.
 */
export function run(args: readonly string[], log: (line: string) => void = console.log): number {
  const [command, ...rest] = args
  const options = parseOptions(rest)
  const known = command === 'all' || SECTIONS.includes(command as SectionName)
  // A list of names fits one kind of thing only.
  if (!options || !known || (options.names && command !== 'monsters' && command !== 'items' && command !== 'backgrounds')) {
    log(USAGE)
    return 2
  }
  if (!clientAvailable) {
    log(`RO client archives (${archiveNames.join(', ')}) not found in ${clientDir}. Set RO_CLIENT_DIR.`)
    return 1
  }

  const grf = GrfSet.open(clientDir, archiveNames, options.fallback ? ['Trinity.grf'] : [])
  try {
    const outDir=options.out ?? defaultOutDir
    let context:ExtractContext|undefined
    for (const section of command === 'all' ? SECTIONS : [command as SectionName]) {
      let result: SectionResult
      if (section === 'palettes') {
        if(options.paletteArchives)grf.includeOptionalArchives(clientDir,['pal.grf','hair-dyes.grf'],archiveNames.length)
        result=extractPalettes({grf,outDir})
      } else if (section === 'minimaps') {
        result = extractMinimaps(grf, outDir)
      } else if (section === 'tables') {
        result = extractTables(grf, outDir)
      } else if (section === 'music') {
        result = extractMusic({ grf, outDir, previous: previousSection(outDir, 'music'), ...(options.kbps === undefined ? {} : { kbps: options.kbps }) })
        const music = result.manifest as MusicManifest
        log(`music: ${Object.keys(music.tracks).length} tracks, ${mb(music.sourceBytes)} MB of mp3 -> ${mb(music.bytes)} MB of ${music.codec} at ${music.bitrateKbps} kbps`)
      } else if (section === 'sounds') {
        result = extractSounds({ grf, outDir, previous: previousSection<SoundsManifest>(outDir, 'sounds'), ...(options.kbps === undefined ? {} : { kbps: options.kbps }) })
        const sounds = result.manifest as SoundsManifest
        log(`sounds: ${Object.keys(sounds.cues).length} cues, ${(sounds.sourceBytes / 1024).toFixed(0)} KB of wav -> ${(sounds.bytes / 1024).toFixed(0)} KB of ${sounds.codec} at ${sounds.bitrateKbps} kbps`)
      } else if (section === 'backgrounds') {
        result = options.names ? extractBackgrounds({ grf, outDir }, options.names) : extractBackgrounds({ grf, outDir })
      } else {
        context??={grf,names:new ClientNames(grf),outDir,directions:options.directions}
        result = extractSection(section, context, options.names)
      }
      writeSection(outDir, section, result)
      const { found, wanted, coverage, seconds, gaps, warnings } = result.report
      log(
        `${section}: ${found} of ${wanted} (${coverage}) in ${seconds.toFixed(1)} s, ` +
          `${gaps.length} gaps, ${warnings.length} warnings`
      )
    }
    log(`Written to ${outDir} (see manifest.json and gap-report.json)`)
    return 0
  } finally {
    grf.close()
  }
}

const mb = (bytes: number) => (bytes / 1_048_576).toFixed(1)

/** A section of an existing manifest.json, or undefined. */
function previousSection<T = MusicManifest>(outDir: string, name: string): Partial<T> | undefined {
  const path = join(outDir, 'manifest.json')
  if (!existsSync(path)) return undefined
  try {
    return (JSON.parse(readFileSync(path, 'utf8')) as Record<string, Partial<T> | undefined>)[name]
  } catch {
    return undefined
  }
}

function extractSection(section: Exclude<SectionName, 'palettes' | 'backgrounds' | 'tables' | 'music' | 'minimaps' | 'sounds'>, context: ExtractContext, names: string[] | undefined): SectionResult {
  switch (section) {
    case 'monsters':
      return extractMonsters(context, names)
    case 'items':
      return extractItems(context, names)
    case 'players':
      return extractPlayers(context)
    case 'ui':
      return extractUi(context)
  }
}

interface Options {
  names?: string[]
  out?: string
  directions: 'needed' | 'all'
  fallback: boolean
  paletteArchives: boolean
  kbps?: number
}

function parseOptions(args: readonly string[]): Options | undefined {
  const options: Options = { directions: 'needed', fallback: true, paletteArchives: true }
  for (let index = 0; index < args.length; index += 2) {
    const value = args[index + 1]
    if (value === undefined) return undefined
    switch (args[index]) {
      case '--names':
        options.names = value.split(',').filter((name) => name !== '')
        break
      case '--out':
        options.out = value
        break
      case '--directions':
        if (value !== 'all' && value !== 'needed') return undefined
        options.directions = value
        break
      case '--fallback':
        if (value !== 'none' && value !== 'trinity') return undefined
        options.fallback = value === 'trinity'
        break
      case '--palette-archives':
        if (value !== 'none' && value !== 'all') return undefined
        options.paletteArchives = value === 'all'
        break
      case '--kbps':
        if (!/^\d+$/.test(value) || Number(value) < 6 || Number(value) > 256) return undefined
        options.kbps = Number(value)
        break
      default:
        return undefined
    }
  }
  return options
}
