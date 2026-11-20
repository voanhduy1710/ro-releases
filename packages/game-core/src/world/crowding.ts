import type { Spawn } from '@ro-idle/game-data'
import type { GameData } from '../data/game-data.ts'
import type { Rng } from '../rng.ts'
import { tuning } from '../tuning.ts'

/**
 * How crowded a map is with monsters, and what follows from it: how long a party looks for its next fight and
 * which monster it meets. Stages 3 and 4 build on these names.
 */

/**
 * How many monsters of a spawn are on the map on average. A spawn with no respawn timer is always full; one with
 * a timer counts as `count × reference / (reference + respawnMs)`. Boss spawns are left out (0): their timers
 * are a system of their own (stage 6).
 */
export function effectiveCount(spawn: Spawn): number {
  if (spawn.boss) return 0
  if (spawn.respawnMs === 0) return spawn.count
  return (spawn.count * tuning.respawnReferenceMs) / (tuning.respawnReferenceMs + spawn.respawnMs)
}

/** Monsters per walkable cell of the map; 0 for an unknown map, one of unknown size or one with no monsters. */
export function crowding(data: GameData, map: string): number {
  const cells = data.map(map)?.walkableCells ?? 0
  if (cells <= 0) return 0
  let monsters = 0
  for (const spawn of data.spawnsOn(map)) monsters += effectiveCount(spawn)
  return monsters / cells
}

/**
 * Game time between the end of one fight and the start of the next. At a given crowding the mean distance to the
 * nearest monster is `0.5 / √crowding` cells; the party walks it at `searchWalkMsPerCell`, on a path
 * `searchPathFactor` times as long as the straight line. Kept between `searchMinMs` and `searchMaxMs`. A map
 * whose number of walkable cells is not known takes `searchUnknownMs`.
 */
export function searchMs(data: GameData, map: string): number {
  const cells = data.map(map)?.walkableCells ?? null
  if (cells === null || cells <= 0) return tuning.searchUnknownMs
  const density = crowding(data, map)
  if (density <= 0) return tuning.searchMaxMs
  const walk = Math.round((0.5 / Math.sqrt(density)) * tuning.searchWalkMsPerCell * tuning.searchPathFactor)
  return Math.min(Math.max(walk, tuning.searchMinMs), tuning.searchMaxMs)
}

/** True when the map has at least one monster a party can meet (boss spawns do not count). */
export function hasMonsters(data: GameData, map: string): boolean {
  return data.spawnsOn(map).some((spawn) => effectiveCount(spawn) > 0)
}

/**
 * The monster a party meets next on the map: each spawn's chance is its share of the effective counts. Uses one
 * roll. Returns undefined when the map has no monsters to meet.
 */
export function pickMonster(data: GameData, map: string, rng: Rng): number | undefined {
  const spawns = data.spawnsOn(map)
  let total = 0
  for (const spawn of spawns) total += effectiveCount(spawn)
  if (total <= 0) return undefined

  let roll = rng.next() * total
  let last: number | undefined
  for (const spawn of spawns) {
    const share = effectiveCount(spawn)
    if (share <= 0) continue
    if (roll < share) return spawn.mobId
    roll -= share
    last = spawn.mobId
  }
  // Only reached when rounding leaves a sliver of the roll over: it belongs to the last spawn.
  return last
}
