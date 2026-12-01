import { cityAccessProblem, cityRoute, placeOf, towns, travelMs, type GameData, type GameState, type PartyId } from '@ro-idle/game-core'

/**
 * The city list (owner's start of the game, 2026-11-30, point 8): every town of the game, one row each, with what
 * the trip costs by the travel rules (design 6.5: 2 minutes a map, Kafra teleports when the party uses them and
 * the purse pays). One tap sends the party (`sendPartyToTown`).
 */
export type CityRow = {
  town: string
  name: string
  /** The party stays in this town now. */
  here: boolean
  /** Maps on the route; null when no route leads there. */
  maps: number | null
  minutes: number | null
  zeny: number
  /** Why the row cannot be tapped, or null. */
  blocked: string | null
}

export function cityRows(state: GameState, data: GameData, partyId: PartyId, mapName: (map: string) => string): CityRow[] {
  const party = state.parties[partyId]
  // Where the engine routes from: the map it stands on, or the map of its trip it has reached.
  const from = party === undefined ? null : placeOf(party, state.clockMs)
  const rows = towns(data).map((town): CityRow => {
    const name = mapName(town)
    const here = party !== undefined && party.targetMap === null && party.town === town && party.location === town && party.activity.kind !== 'travelling'
    if (party === undefined || from === null) return { town, name, here, maps: null, minutes: null, zeny: 0, blocked: 'No party' }
    if (party.members.length === 0) return { town, name, here, maps: null, minutes: null, zeny: 0, blocked: 'The party has no members' }
    const blocked = cityAccessProblem(data, party)
    if (blocked !== null) return { town, name, here, maps: null, minutes: null, zeny: 0, blocked }
    const plan = cityRoute(state, data, party, from, town)
    if (plan === null) return { town, name, here, maps: null, minutes: null, zeny: 0, blocked: 'No route: the ship there is not in the game data' }
    return { town, name, here, maps: plan.route.length, minutes: travelMs(plan.route) / 60_000, zeny: plan.cost, blocked: here ? 'The party is here' : null }
  })
  // Reachable towns first, by name; the rest after.
  return rows.sort((a, b) => Number(a.maps === null) - Number(b.maps === null) || a.name.localeCompare(b.name))
}

/** "3 maps · 6 min · 1,800 zeny" (zeny left out when the trip is on foot). */
export function tripText(row: CityRow): string {
  if (row.here) return 'Here'
  if (row.maps === null || row.minutes === null) return row.blocked ?? ''
  const maps = row.maps === 1 ? '1 map' : `${row.maps} maps`
  const zeny = row.zeny > 0 ? ` · ${row.zeny.toLocaleString('en-US')} zeny` : ''
  return `${maps} · ${row.minutes} min${zeny}`
}
