import type { GameData } from '../data/game-data.ts'
import type { PartyActivity } from '../state/types.ts'
import { shortestRoute, travelMs } from '../world/map-graph.ts'

/** A party setting out along `route` at `atMs`. */
export function travelling(route: string[], to: 'map' | 'town', atMs: number): Extract<PartyActivity, { kind: 'travelling' }> {
  return { kind: 'travelling', route, arriveAtMs: atMs + travelMs(route), to }
}

/**
 * The way from a map back to the party's town. A trip to town costs the same as the trip out (design 6.5), so it
 * is the route from the town to the map walked backwards, even where a warp on it is one-way. Where the town has
 * no route to the map, the real route in is used; and a party that cannot get home at all (it stands on a map
 * that travel would never have let it reach, from a save older than travel) is taken there in the time of one
 * map, as by a Butterfly Wing.
 */
export function routeToTown(data: GameData, from: string, town: string): string[] {
  if (from === town) return []
  const out = shortestRoute(data, town, from)
  if (out !== null) return [...out.slice(0, -1).reverse(), town]
  return shortestRoute(data, from, town) ?? [town]
}
