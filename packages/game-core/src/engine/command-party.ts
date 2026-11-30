import type { GameData } from '../data/game-data.ts'
import { placeOf } from '../party/activity.ts'
import { routeForParty, routeToTown, travelling } from '../party/travel.ts'
import type { GameState, Party, PartyActivity } from '../state/types.ts'
import { tuning } from '../tuning.ts'
import { hasMonsters } from '../world/crowding.ts'
import type { RoutePlan } from '../world/map-graph.ts'
import { isTown, townOf } from '../world/town.ts'
import { refuse } from './command-kit.ts'
import type { Command, CommandResult } from './command-types.ts'
import { openDraft, putParty } from './draft.ts'
import type { Draft } from './draft.ts'
import { chargeRoute } from './trips.ts'
import { writeBackPlayers } from './write-back.ts'
import { loseFightOnChange } from '../account/party-admin.ts'
import { withoutRatesForNewMap } from '../background/rates.ts'

/** The commands that send a party somewhere. */

/** A party in town starts its service now: it is healed and restocked when the service time is over. */
function served(state: GameState): PartyActivity {
  return { kind: 'restocking', doneAtMs: state.clockMs + tuning.townServiceMs }
}

/**
 * Lets parties that wait in town because a restock failed try again: the player changed something (a restock
 * list, the storage, the zeny). `only` limits it to one party.
 */
export function retryRestock(draft: Draft, only?: string | null): void {
  for (const party of Object.values(draft.state.parties)) {
    if (party.activity.kind !== 'held' || party.activity.reason !== 'restockFailed') continue
    if (only !== undefined && party.id !== only) continue
    putParty(draft, { ...party, activity: served(draft.state) })
  }
}

export function setPartyMap(state: GameState, data: GameData, command: Extract<Command, { kind: 'setPartyMap' }>): CommandResult {
  const partyId = command.partyId
  const sentParty = typeof partyId === 'string' && Object.hasOwn(state.parties, partyId) ? state.parties[partyId] : undefined
  if (sentParty === undefined) {
    return refuse(state, { kind: 'unknownParty', partyId: String(partyId), message: `There is no party ${String(partyId)}.` })
  }
  // An empty party has no one to travel (and would arrive for free; final review F10).
  if (command.map !== null && sentParty.members.length === 0) return refuse(state, { kind: 'rule', rule: 'emptyParty', message: `${sentParty.name} has no members.` })
  const map = command.map
  const here = placeOf(sentParty, state.clockMs)
  let plan: RoutePlan | null = null
  if (map !== null) {
    if (typeof map !== 'string' || data.map(map) === undefined) {
      return refuse(state, { kind: 'unknownMap', map: String(map), message: `There is no map ${String(map)}.` })
    }
    if (isTown(data, map)) return refuse(state, { kind: 'isTown', map, message: `${map} is a town: parties do not farm there.` })
    if (!hasMonsters(data, map)) return refuse(state, { kind: 'noMonsters', map, message: `There is nothing to fight on ${map}.` })
    // Stage 4 Task 10: with Kafra teleports when the party uses them and the purse pays for the whole route.
    plan = routeForParty(state, data, sentParty, here, map)
    if (plan === null) return refuse(state, { kind: 'noRoute', from: here, map, message: `No route leads from ${here} to ${map}.` })
  }
  // Already farming it, or on a trip that ends with it: nothing to change.
  const waiting = sentParty.activity.kind === 'idle' || sentParty.activity.kind === 'held'
  if (sentParty.targetMap === map && !waiting) return { state, error: null }

  const draft = openDraft(state)
  // Owner decision O2 (2026-11-30): sent away in a fight (home included), the party loses that fight as if a member
  // left (account/party-admin.ts `loseFightOnChange`): deaths, wipe streak + 1, in its town at once. It sets out from
  // there once served. A party not in a fight is given back as it was.
  const party = loseFightOnChange(draft, data, sentParty)
  if (party.encounter !== null) writeBackPlayers(draft, party.encounter)

  const travels = party.activity.kind === 'travelling'
  const inTown = !travels && isTown(data, party.location)
  const town = map === null ? party.town : (townOf(data, map) ?? party.town)
  const someoneDead = party.members.some((id) => (draft.state.characters[id]?.hp ?? 1) <= 0)

  let activity: PartyActivity
  if (inTown) {
    // Served before it leaves; a service already under way just goes on. With nowhere to go it stays.
    activity = party.activity.kind === 'restocking' ? party.activity : map === null ? { kind: 'idle' } : served(state)
  } else if (plan === null || someoneDead) {
    // Home, or to the town first because the dead cannot fight: they are raised there and walk on by themselves.
    activity = travelling(routeToTown(data, here, town), 'town', state.clockMs)
  } else {
    chargeRoute(draft, plan)
    activity = travelling(plan.route, 'map', state.clockMs)
  }

  // A lost fight put the party in its town (`wipeParty`).
  // The old map's rates and their share of time in fights mean nothing for the new map (owner decision O3).
  const sent: Party = { ...withoutRatesForNewMap(party), targetMap: map, town, location: party === sentParty ? here : party.location, activity, encounter: null }
  putParty(draft, sent)
  return { state: draft.state, error: null }
}
