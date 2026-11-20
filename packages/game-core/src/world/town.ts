import type { GameMap, Shop } from '@ro-idle/game-data'
import type { GameData } from '../data/game-data.ts'
import { tuning } from '../tuning.ts'
import { hasMonsters } from './crowding.ts'
import { hopsBetween } from './map-graph.ts'

/**
 * Which maps are towns, which maps can be farmed, where a town's shops are and which town a farming map belongs
 * to. A party is in a town only to be served: towns are never farming maps, although most hold a Wild Rose.
 */

/**
 * Builder's call (contract A7): maps that are towns although the reference gives them no `town` flag. `morocc`
 * lost the flag to `moc_ruins`; `moscovia` never had it. Pinned by a test, so a new import that changes the
 * flags is noticed.
 */
export const TOWNS_WITHOUT_FLAG: readonly string[] = ['morocc', 'moscovia']

type Towns = {
  towns: readonly string[]
  farmable: readonly GameMap[]
  shops: Map<string, readonly Shop[]>
  townOf: Map<string, string | null>
}

/** Worked out once per `GameData`; none of it is game state. */
const cache = new WeakMap<GameData, Towns>()

function townsOf(data: GameData): Towns {
  let known = cache.get(data)
  if (known === undefined) {
    const isTownMap = (map: GameMap): boolean => map.flags.includes('town') || TOWNS_WITHOUT_FLAG.includes(map.name)
    const towns = data.maps().filter(isTownMap).map((map) => map.name).sort()
    const farmable = data.maps().filter((map) => !isTownMap(map) && hasMonsters(data, map.name))
    known = { towns, farmable, shops: new Map(), townOf: new Map() }
    cache.set(data, known)
  }
  return known
}

/** Every town, in alphabetical order. */
export function towns(data: GameData): readonly string[] {
  return townsOf(data).towns
}

export function isTown(data: GameData, map: string): boolean {
  return townsOf(data).towns.includes(map)
}

/** Every map a party can be sent to farm: it has monsters to meet and is not a town. In the order of `maps.json`. */
export function farmableMaps(data: GameData): readonly GameMap[] {
  return townsOf(data).farmable
}

/**
 * The shops a party in this town buys from: those on the town map, and those on maps without monsters that are
 * not towns themselves, up to `tuning.townShopHops` portals away (the Tool Dealers stand indoors). In the order
 * of `shops.json`.
 */
export function townShops(data: GameData, town: string): readonly Shop[] {
  const known = townsOf(data)
  let shops = known.shops.get(town)
  if (shops === undefined) {
    const near = new Set([town])
    let edge = [town]
    for (let hop = 0; hop < tuning.townShopHops; hop++) {
      const next: string[] = []
      for (const map of edge) {
        for (const warp of data.warpsFrom(map)) {
          // Only doors count (an NPC of morocc warps into a house of Rachel), and another town one door away
          // (moc_ruins beside morocc) keeps its shops to itself.
          const beside = warp.toMap
          if (warp.via !== 'portal' || near.has(beside) || data.spawnsOn(beside).length > 0 || known.towns.includes(beside)) continue
          near.add(beside)
          next.push(beside)
        }
      }
      edge = next
    }
    shops = data.shops().filter((shop) => near.has(shop.map))
    known.shops.set(town, shops)
  }
  return shops
}

/** True when a party can restock its potions in this town: one of its shops sells the staple item. */
function hasToolDealer(data: GameData, town: string): boolean {
  return townShops(data, town).some((shop) => shop.items.some((item) => item.itemId === tuning.townStapleItemId))
}

/**
 * The town a party farming `map` returns to: the town with a Tool Dealer from which the map is the fewest maps
 * away, going out from the town (ties: the first in alphabetical order). Null when no such town has a route to
 * the map.
 */
export function townOf(data: GameData, map: string): string | null {
  const known = townsOf(data)
  let town = known.townOf.get(map)
  if (town === undefined) {
    town = null
    let fewest = Infinity
    for (const candidate of known.towns) {
      const hops = hopsBetween(data, candidate, map)
      if (hops === null || hops >= fewest || !hasToolDealer(data, candidate)) continue
      town = candidate
      fewest = hops
    }
    known.townOf.set(map, town)
  }
  return town
}
