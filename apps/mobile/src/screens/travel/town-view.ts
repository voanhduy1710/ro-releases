import { cityAccessProblem, isTown, type GameData, type GameState, type PartyId } from '@ro-idle/game-core'
import { mapDisplayName } from '../../data/map-names.ts'

/** What the Town button does for a party: open the city list, send it to its home town, or nothing (with the reason). */
export type TownAction = { kind: 'cityList' } | { kind: 'home'; town: string } | { kind: 'none'; reason: string }

/**
 * The Town button's action. In a town (held included) with nothing running: the Kafra city list. In a field, a training
 * ground or on the way to a map: `setPartyMap(null)` sends it to `party.town`. Already in or heading to its town, or
 * without members: nothing.
 */
export function townAction(state: GameState, data: GameData, partyId: PartyId): TownAction {
  const party = state.parties[partyId]
  if (party === undefined) return { kind: 'none', reason: 'No party' }
  if (party.members.length === 0) return { kind: 'none', reason: 'No members' }
  if (cityAccessProblem(data, party) === null) return { kind: 'cityList' }
  const travelling = party.activity.kind === 'travelling'
  if (party.targetMap === null && travelling && party.activity.kind === 'travelling' && party.activity.to === 'town') {
    return { kind: 'none', reason: `On the way to ${mapDisplayName(party.town)}` }
  }
  const home = party.targetMap === null && !travelling && (isTown(data, party.location) || party.location === party.town)
  if (home) return { kind: 'none', reason: `Already in ${mapDisplayName(party.town)}` }
  return { kind: 'home', town: party.town }
}
