import type { GameMap } from '@ro-idle/game-data'
import type { MapCache } from './map-cache.ts'
import { mapName, type NpcEntry } from './npc-script.ts'
import { ImportError, type Reference } from './reference.ts'
import type { Report } from './report.ts'

/** The list of maps the map server loads. */
const MAPS_CONF = 'conf/maps_athena.conf'

/** Maps the server loads, from its `map: name` lines; commented-out lines are not loaded. */
export function listServerMaps(ref: Reference): string[] {
  if (!ref.exists(MAPS_CONF)) throw new ImportError(MAPS_CONF, null, 'file does not exist')
  const names: string[] = []
  for (const raw of ref.readText(MAPS_CONF).split(/\r?\n/)) {
    const match = /^map\s*:\s*(\S+)/.exec(raw.replace(/\/\/.*$/, '').trim())
    if (match !== null) names.push(mapName(match[1] ?? ''))
  }
  return names
}

/**
 * Builds the map list: every map the server loads, plus every map that spawns, warps or shops refer to.
 * A map without an entry in the map cache gets `walkableCells: null` and is reported, whether the server lists it
 * or only a script mentions it.
 */
export function importMaps(
  serverMaps: string[],
  referenced: Iterable<string>,
  cache: MapCache,
  entries: NpcEntry[],
  report: Report
): GameMap[] {
  const flags = mapFlags(entries)
  const listed = new Set(serverMaps)
  const maps: GameMap[] = []

  for (const name of new Set([...serverMaps, ...referenced])) {
    const cached = cache.get(name)
    if (!listed.has(name)) report.warn('map-not-loaded-by-server', MAPS_CONF, name, 'used by a spawn, warp or shop')
    if (cached === null) report.warn('map-missing-from-cache', 'db/map_cache.dat', name, 'imported without size or walkable cells')
    maps.push({
      name,
      width: cached?.width ?? null,
      height: cached?.height ?? null,
      walkableCells: cached?.walkableCells ?? null,
      flags: [...(flags.get(name) ?? [])].sort()
    })
  }
  return maps
}

/** `<map> TAB mapflag TAB <flag>[ TAB <value>]` lines; a value of `off` switches the flag off again. */
function mapFlags(entries: NpcEntry[]): Map<string, Set<string>> {
  const flags = new Map<string, Set<string>>()
  for (const entry of entries) {
    if (entry.type !== 'mapflag') continue
    const map = mapName(entry.position)
    const set = flags.get(map) ?? new Set<string>()
    const flag = entry.name.toLowerCase()
    if (entry.parameters.toLowerCase() === 'off') set.delete(flag)
    else set.add(flag)
    flags.set(map, set)
  }
  return flags
}
