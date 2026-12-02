import { farmableMaps, shortestRoute, travelMs, type GameData } from '@ro-idle/game-core'
import type { Element } from '@ro-idle/game-data'
import { mapDropNames } from './map-areas.ts'

/** One monster living on a map, as the picker shows it. */
export interface MapMonster {
  id: number
  name: string
  level: number
  element: Element
}

/** How a map's monsters compare with the party's leader: a rough hint, not a promise. */
export type Difficulty = 'easy' | 'fair' | 'hard' | 'deadly'

export interface MapRow {
  map: string
  name: string
  /** The few monsters shown on the row, weakest first; `moreMonsters` is how many were left out. */
  monsters: MapMonster[]
  moreMonsters: number
  /** Maps to cross; null when there is no route from where the party is. */
  hops: number | null
  /** Game time the trip takes; null when there is no route. */
  travelMs: number | null
  reachable: boolean
  /** Null when the map has nothing to measure (only bosses). */
  difficulty: Difficulty | null
}

/** How many monsters a row names before saying "and 3 more". */
export const ROW_MONSTERS = 4

/** Every monster of a map once (bosses too), weakest first: by level, then name. */
export function monstersOn(data: GameData, map: string): MapMonster[] {
  const seen = new Map<number, MapMonster>()
  for (const spawn of data.spawnsOn(map)) {
    const mob = data.mob(spawn.mobId)
    if (mob === undefined || seen.has(mob.id)) continue
    seen.set(mob.id, { id: mob.id, name: mob.name, level: spawn.level ?? mob.level, element: mob.element })
  }
  return [...seen.values()].sort((a, b) => a.level - b.level || a.name.localeCompare(b.name))
}

/** The hint for a character of `level` against a map: the average level of its ordinary monsters, weighted by count. */
export function difficultyOn(data: GameData, map: string, level: number): Difficulty | null {
  let total = 0
  let count = 0
  for (const spawn of data.spawnsOn(map)) {
    const mob = data.mob(spawn.mobId)
    if (mob === undefined || mob.isMvp || spawn.boss) continue
    total += (spawn.level ?? mob.level) * spawn.count
    count += spawn.count
  }
  if (count === 0) return null
  const gap = total / count - level
  if (gap <= -5) return 'easy'
  if (gap < 4) return 'fair'
  if (gap < 10) return 'hard'
  return 'deadly'
}

/** The words for a hint. */
export const difficultyText: Record<Difficulty, string> = { easy: 'Easy', fair: 'Fair', hard: 'Hard', deadly: 'Deadly' }

/** A trip time in whole minutes: `4 min`. */
export function tripText(ms: number): string {
  const minutes = Math.round(ms / 60_000)
  return minutes === 0 ? 'here' : `${minutes} min`
}

export interface MapRowsInput {
  /** The map the party stands on (`placeOf`). */
  from: string
  /** The party leader's base level, for the difficulty hint. */
  level: number
  /** Narrows the list to maps whose name, code or monsters contain this text. */
  query?: string
  /** The readable name of a map (`mapDisplayName`). */
  nameOf(map: string): string
}

function matches(needle: string, map: string, name: string, monsters: readonly MapMonster[]): boolean {
  return map.includes(needle) || name.toLowerCase().includes(needle) || monsters.some((monster) => monster.name.toLowerCase().includes(needle))
}

/** Every map a party can farm, with the way there from `from`. Reachable maps come first, nearest first. */
export function mapRows(data: GameData, { from, level, query = '', nameOf }: MapRowsInput): MapRow[] {
  const needle = query.trim().toLowerCase()
  const rows: MapRow[] = []
  for (const { name: map } of farmableMaps(data)) {
    const monsters = monstersOn(data, map)
    const name = nameOf(map)
    if (needle !== '' && !matches(needle, map, name, monsters) && !mapDropNames(data, map).some(name => name.toLowerCase().includes(needle))) continue
    const route = shortestRoute(data, from, map)
    rows.push({
      map,
      name,
      monsters: monsters.slice(0, ROW_MONSTERS),
      moreMonsters: Math.max(0, monsters.length - ROW_MONSTERS),
      hops: route === null ? null : route.length,
      travelMs: route === null ? null : travelMs(route),
      reachable: route !== null,
      difficulty: difficultyOn(data, map, level)
    })
  }
  return rows.sort((a, b) => Number(b.reachable) - Number(a.reachable) || (a.travelMs ?? 0) - (b.travelMs ?? 0) || a.name.localeCompare(b.name))
}
