import type { GameData } from '../data/game-data.ts'
import type { GameState, Party } from '../state/types.ts'
import type { RoutePlan } from '../world/map-graph.ts'
import { isTown } from '../world/town.ts'
import { routeForParty } from './travel.ts'

/**
 * Owner 2026-12-01, confirmed by coordinator: direct city-list links to/from the five islands, with the usual
 * per-map time and no invented fee. These links have no Kafra price, so cost 0, as an ordinary unpriced route.
 * Deliberately replaces the reference's 10,000 zeny outbound ships (npc/cities/ayothaya.txt:61,
 * brasilis.txt:27,41, gonryun.txt:105, louyang.txt:75, moscovia.txt:82); no Alberta detour.
 * This is a city-list rule only: normal field routes and the reference graph are unchanged.
 */
export const ISLAND_TOWNS: readonly string[] = ['ayothaya', 'brasilis', 'gonryun', 'louyang', 'moscovia']

export function cityRoute(state: GameState, data: GameData, party: Party, from: string, town: string): RoutePlan | null {
  if (from !== town && isTown(data, from) && isTown(data, town) && (ISLAND_TOWNS.includes(town) || ISLAND_TOWNS.includes(from))) {
    return { route: [town], cost: 0 }
  }
  return routeForParty(state, data, party, from, town)
}
