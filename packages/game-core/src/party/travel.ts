import type { GameData } from '../data/game-data.ts'
import type { GameState, Party, PartyActivity } from '../state/types.ts'
import { planRoute, shortestRoute, travelMs, type RoutePlan } from '../world/map-graph.ts'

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

/**
 * The route a party takes from `from` to `to` when it sets out now, with what it costs: with Kafra teleports when
 * the party uses them and the account's zeny pays for the whole route (each member pays), on foot (cost 0)
 * otherwise. The cost is part of the plan, so the route may be copied freely; pass the plan to `chargeRoute`.
 *
 * setPartyMap's direct start (engine/command-party.ts) still calls shortestRoute without options, so a party that
 * is not in a town walks; wiring it to this function and chargeRoute is the one open line of stage 4 Task 10.
 */
export function routeForParty(state: GameState, data: GameData, party: Party, from: string, to: string): RoutePlan | null {
  const options = party.useKafra ? { kafra: true, zeny: state.account.zeny, members: party.members.length } : undefined
  return planRoute(data, from, to, options)
}
