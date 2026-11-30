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

/**
 * The city list (owner's start of the game, 2026-11-30, point 8): sends a party to a town, where it stays and which
 * becomes its town. It goes by the travel rules of `setPartyMap` (design 6.5): the shortest route, 2 minutes a map,
 * with Kafra teleports when the party uses them and the purse pays (each member pays); a fight in progress is lost
 * as for any send (owner decision O2). Refused with `unknownParty`, `rule: emptyParty`, `unknownMap`, `rule:
 * notATown`, and `noRoute` (the island towns: no ship is in the reference's warps). Naming the town the party
 * already stays in, or is already going to, changes nothing.
 */
export function sendPartyToTown(state: GameState, data: GameData, command: Extract<Command, { kind: 'sendPartyToTown' }>): CommandResult {
  const partyId = command.partyId
  const sentParty = typeof partyId === 'string' && Object.hasOwn(state.parties, partyId) ? state.parties[partyId] : undefined
  if (sentParty === undefined) {
    return refuse(state, { kind: 'unknownParty', partyId: String(partyId), message: `There is no party ${String(partyId)}.` })
  }
  if (sentParty.members.length === 0) return refuse(state, { kind: 'rule', rule: 'emptyParty', message: `${sentParty.name} has no members.` })
  const town: unknown = command.town
  if (typeof town !== 'string' || data.map(town) === undefined) return refuse(state, { kind: 'unknownMap', map: String(town), message: `There is no map ${String(town)}.` })
  if (!isTown(data, town)) return refuse(state, { kind: 'rule', rule: 'notATown', message: `${town} is not a town.` })
  const here = placeOf(sentParty, state.clockMs)
  const staying = sentParty.targetMap === null && sentParty.town === town
  const goingThere = sentParty.activity.kind === 'travelling' && sentParty.activity.to === 'town'
  if (staying && (goingThere || (sentParty.activity.kind !== 'travelling' && sentParty.location === town))) return { state, error: null }
  if (routeForParty(state, data, sentParty, here, town) === null) {
    return refuse(state, { kind: 'noRoute', from: here, map: town, message: `No route leads from ${here} to ${town}.` })
  }

  const draft = openDraft(state)
  const party = loseFightOnChange(draft, data, sentParty)
  if (party.encounter !== null) writeBackPlayers(draft, party.encounter)
  // A lost fight put the party in its old town; it sets out from there.
  const from = party === sentParty ? here : party.location
  let activity: PartyActivity
  if (from === town) {
    activity = party.activity.kind === 'restocking' ? party.activity : served(draft.state)
  } else {
    const plan = routeForParty(draft.state, data, party, from, town)
    if (plan === null) return refuse(state, { kind: 'noRoute', from, map: town, message: `No route leads from ${from} to ${town}.` })
    chargeRoute(draft, plan)
    activity = travelling(plan.route, 'town', state.clockMs)
  }
  putParty(draft, { ...withoutRatesForNewMap(party), targetMap: null, town, location: from, activity, encounter: null })
  return { state: draft.state, error: null }
}

/**
 * Puts a party in a town at once, as an NPC's warp does (Hanson at the end of the training grounds,
 * npc/pre-re/jobs/novice/novice.txt:3376-3728): no travel time, nothing to pay. The town becomes its town, it has no
 * map to farm and is served there (healed and restocked). A fight in progress is lost as for any send (owner
 * decision O2). Nothing changes for a party already standing idle in that town.
 */
export function warpPartyToTown(draft: Draft, data: GameData, sentParty: Party, town: string): void {
  const standing = sentParty.activity.kind === 'idle' || sentParty.activity.kind === 'restocking' || sentParty.activity.kind === 'held'
  if (sentParty.targetMap === null && sentParty.town === town && sentParty.location === town && standing) return
  const party = loseFightOnChange(draft, data, sentParty)
  if (party.encounter !== null) writeBackPlayers(draft, party.encounter)
  const activity = party.activity.kind === 'restocking' && party.location === town ? party.activity : served(draft.state)
  putParty(draft, { ...withoutRatesForNewMap(party), targetMap: null, town, location: town, activity, encounter: null })
}
