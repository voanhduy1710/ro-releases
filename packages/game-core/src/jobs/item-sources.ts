import type { GameData } from '../data/game-data.ts'
import { effectiveCount } from '../world/crowding.ts'
import { shortestRoute } from '../world/map-graph.ts'
import { farmableMaps, towns, townShops } from '../world/town.ts'
import { TRAINING_GROUND } from '../world/training-ground.ts'

/**
 * Where to get a job change item (owner's start of the game, 2026-11-30, point 7): the maps whose monsters drop it,
 * from the reference's spawns and drop tables, and the towns whose NPC shops sell it. Advice for the checklist only;
 * nothing here is game state and no fight depends on it.
 */

/** A map that drops the item: its chance per monster met, out of 10,000, and the monsters that drop it. */
export type FarmSpot = {
  map: string
  /** Out of 10,000 monsters met on the map (each kind's share of the map's monsters times its drop rate), rounded down. */
  perTenThousand: number
  /** The monsters of the map that drop it, with their own drop rate out of 10,000; the highest rate first. */
  mobs: { mobId: number; rate: number }[]
}

const cache = new WeakMap<GameData, Map<number, readonly FarmSpot[]>>()

/** Every farmable map that drops the item, the best chance per monster met first (ties: map name). */
function allSpots(data: GameData, itemId: number): readonly FarmSpot[] {
  let byItem = cache.get(data)
  if (byItem === undefined) {
    byItem = new Map()
    cache.set(data, byItem)
  }
  const known = byItem.get(itemId)
  if (known !== undefined) return known
  const spots: FarmSpot[] = []
  for (const map of farmableMaps(data)) {
    let total = 0
    let weighted = 0
    const mobs = new Map<number, number>()
    for (const spawn of data.spawnsOn(map.name)) {
      const count = effectiveCount(spawn)
      if (count <= 0) continue
      total += count
      const rate = (data.mob(spawn.mobId)?.drops ?? []).filter((drop) => drop.itemId === itemId).reduce((best, drop) => Math.max(best, drop.rate), 0)
      if (rate <= 0) continue
      weighted += count * rate
      mobs.set(spawn.mobId, rate)
    }
    if (mobs.size === 0 || total <= 0) continue
    const perTenThousand = Math.floor(weighted / total)
    if (perTenThousand <= 0) continue
    spots.push({ map: map.name, perTenThousand, mobs: [...mobs].map(([mobId, rate]) => ({ mobId, rate })).sort((a, b) => b.rate - a.rate || a.mobId - b.mobId) })
  }
  spots.sort((a, b) => b.perTenThousand - a.perTenThousand || (a.map < b.map ? -1 : a.map > b.map ? 1 : 0))
  byItem.set(itemId, spots)
  return spots
}

/**
 * The best maps to farm an item, at most `limit`. With `from`, only maps a party standing there can reach (the
 * training grounds are left behind for good, as in RO). While still there, its drops are shown first so the player
 * can collect the owner-selected hand-ins before choosing a guild and leaving.
 */
export function farmSpots(data: GameData, itemId: number, from?: string, limit = 3): FarmSpot[] {
  const found: FarmSpot[] = []
  const spots = allSpots(data, itemId)
  const ordered = from?.startsWith('new_1-') === true
    ? [...spots.filter((spot) => spot.map === TRAINING_GROUND.map), ...spots.filter((spot) => spot.map !== TRAINING_GROUND.map)]
    : spots
  for (const spot of ordered) {
    if (found.length >= limit) break
    if (from !== undefined && from !== spot.map && shortestRoute(data, from, spot.map) === null) continue
    found.push(spot)
  }
  return found
}

/** The towns whose shops (`townShops`: in town or a door away) sell the item, in alphabetical order. */
export function shopTowns(data: GameData, itemId: number): string[] {
  return towns(data).filter((town) => townShops(data, town).some((shop) => shop.items.some((item) => item.itemId === itemId)))
}
