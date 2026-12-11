import type { GameData } from '../data/game-data.ts'
import { refuse } from '../engine/command-kit.ts'
import type { Command, CommandResult } from '../engine/command-types.ts'
import { openDraft, putParty, takeZeny } from '../engine/draft.ts'
import type { PartyRun } from '../engine/party-run.ts'
import type { Character, CharacterId, GameState, Party, PartyId } from '../state/types.ts'
import { tuning } from '../tuning.ts'
import { outOfStock } from './activity.ts'
import { routeForParty, travelling } from './travel.ts'

/**
 * A party wipe and the hold after three in a row (stage 4 Task 4, design 6.4).
 *
 * A wipe is every member dead at the same moment (the fight ends `playersDead`). Each member has already paid its
 * 1% at its death. The party is in its town at once, is served there for `townServiceMs` (full HP and SP for
 * everyone, the dead included, and a restock), and travels back to its map - unless this was wipe number
 * `wipesBeforeHold` in a row (owner's rule): then it stays in town, `held` for `wipes`, with one `partyHeld` event,
 * until the player sends `resumeParty` or a new map.
 *
 * The streak returns to 0 after `wipeStreakResetMs` of fighting time (time inside fights) with no wipe, and when
 * the player does something about it: `resumeParty`, `setPartyMap`, or any change to a member's gear, skills,
 * rules or the party's membership (`resetStreakAfterCommand`, called by `applyCommand`) - except that a member
 * leaving in a fight loses it (owner decision L3) and that wipe is counted.
 */

/** Every member died: the party is in its town at once and is served; the streak grows. Changes the party given. */
export function wipeParty(partyRun: PartyRun, atMs: number): void {
  const party = partyRun.party
  party.location = party.town
  party.wipeStreak += 1
  party.wipeFreeFightMs = 0
  party.activity = { kind: 'restocking', doneAtMs: atMs + tuning.townServiceMs }
  partyRun.events?.push({ kind: 'partyWiped', atMs, partyId: party.id, town: party.town, wipeStreak: party.wipeStreak })
}

/**
 * The town's service is done for a party that has wiped `wipesBeforeHold` times in a row: it stays in town, held,
 * with one `partyHeld` event. Returns false (and does nothing) for any other party. Changes the party given.
 */
export function holdAfterWipes(partyRun: PartyRun, atMs: number): boolean {
  const party = partyRun.party
  if (party.wipeStreak < tuning.wipesBeforeHold) return false
  party.activity = { kind: 'held', reason: 'wipes' }
  partyRun.events?.push({ kind: 'partyHeld', atMs, partyId: party.id, reason: 'wipes' })
  return true
}

/**
 * A fight of the party ended without a wipe after `fightMs` of game time. While the party has a streak, that time
 * counts toward `wipeStreakResetMs`; reaching it sets the streak back to 0. A party with no streak keeps no count
 * (its state stays as it was). Changes the party given.
 */
export function countWipeFreeFight(party: Party, fightMs: number): void {
  if (party.wipeStreak <= 0) return
  const total = (party.wipeFreeFightMs ?? 0) + Math.max(0, fightMs)
  if (total >= tuning.wipeStreakResetMs) {
    party.wipeStreak = 0
    party.wipeFreeFightMs = 0
  } else party.wipeFreeFightMs = total
}

/** The party with its wipe streak and its count back at 0; the very same object when both already are. */
export function withoutStreak(party: Party): Party {
  if (party.wipeStreak === 0 && (party.wipeFreeFightMs ?? 0) === 0) return party
  return { ...party, wipeStreak: 0, wipeFreeFightMs: 0 }
}

type ResumeParty = Extract<Command, { kind: 'resumeParty' }>

/**
 * `resumeParty { partyId }`: releases a hold of either reason, with the streak back at 0. A party held after its
 * wipes was served already and sets out for its map at once (`travelling`; Kafra as on any trip from town); one
 * held because a restock failed, or with a member who now lacks an item of its restock list, is served again first.
 * A party with no map stays idle. Refused for a party that is not held.
 */
export function resumeParty(state: GameState, data: GameData, command: ResumeParty): CommandResult {
  const partyId: unknown = command.partyId
  const party = typeof partyId === 'string' && Object.hasOwn(state.parties, partyId) ? state.parties[partyId] : undefined
  if (party === undefined) {
    return refuse(state, { kind: 'unknownParty', partyId: String(partyId), message: `There is no party ${String(partyId)}.` })
  }
  if (party.activity.kind !== 'held') {
    return refuse(state, { kind: 'rule', rule: 'notHeld', message: `Party ${party.name} is not waiting in town.` })
  }
  const draft = openDraft(state)
  const released = withoutStreak(party)
  const lacking = party.members.some((id) => {
    const member = state.characters[id]
    return member !== undefined && outOfStock(member).length > 0
  })
  if (party.activity.reason === 'restockFailed' || lacking) {
    putParty(draft, { ...released, activity: { kind: 'restocking', doneAtMs: state.clockMs + tuning.townServiceMs } })
    return { state: draft.state, error: null }
  }
  const plan = party.targetMap === null ? null : routeForParty(state, data, party, party.location, party.targetMap)
  if (plan === null) {
    putParty(draft, { ...released, activity: { kind: 'idle' } })
    return { state: draft.state, error: null }
  }
  // The Kafra teleports of the route are paid as the trip starts, as `chargeRoute` does (engine/trips.ts).
  if (plan.cost > 0) takeZeny(draft, plan.cost)
  putParty(draft, { ...released, activity: travelling(plan.route, 'map', state.clockMs) })
  return { state: draft.state, error: null }
}

/** The fields of a character whose change means the player did something about a party's wipes. */
function setUpChanged(before: Character, after: Character): boolean {
  if (before === after) return false
  return (
    before.job !== after.job ||
    before.ammo !== after.ammo ||
    (before.equipment !== after.equipment && !sameJson(before.equipment, after.equipment)) ||
    (before.skills !== after.skills && !sameJson(before.skills, after.skills)) ||
    (before.stats !== after.stats && !sameJson(before.stats, after.stats)) ||
    (before.skillRules !== after.skillRules && !sameJson(before.skillRules, after.skillRules)) ||
    (before.restock !== after.restock && !sameJson(before.restock, after.restock)) ||
    (before.carried !== after.carried && !sameJson(before.carried, after.carried))
  )
}

function sameJson(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

function sameMembers(a: readonly CharacterId[], b: readonly CharacterId[]): boolean {
  return a.length === b.length && a.every((id, index) => b[index] === id)
}

/**
 * Called by `applyCommand` after every command that was carried out, with the state before and after it: the wipe
 * streak of a party returns to 0 when the command was `setPartyMap` for it, or changed its membership, or changed
 * the gear (equipment, ammunition), skills, stats, job, rule list, restock list or carried items of one of its
 * members. Done here, in one place every command passes through, so no command has to remember it. Gives back
 * `after` itself when no streak changed.
 */
export function resetStreakAfterCommand(before: GameState, after: GameState, command: Command): GameState {
  if (before === after) return after
  const reset: PartyId[] = []
  for (const [id, party] of Object.entries(after.parties)) {
    if (party.wipeStreak === 0 && (party.wipeFreeFightMs ?? 0) === 0) continue
    const old = before.parties[id]
    if (old === undefined) continue
    // Owner decision L3: a member leaving that lost a fight counts that loss as a wipe ("the same result as
    // losing"), so the streak it just grew is kept rather than reset by the same change (approved 2026-11-30). Only such a lost fight
    // (account/party-admin.ts `loseFightOnChange`) makes a command grow a streak.
    if (party.wipeStreak > old.wipeStreak) continue
    const acted =
      (command.kind === 'setPartyMap' && command.partyId === id) ||
      !sameMembers(old.members, party.members) ||
      party.members.some((memberId) => {
        const was = before.characters[memberId]
        const is = after.characters[memberId]
        return was !== undefined && is !== undefined && setUpChanged(was, is)
      })
    if (acted) reset.push(id)
  }
  if (reset.length === 0) return after
  const parties = { ...after.parties }
  for (const id of reset) parties[id] = withoutStreak(parties[id] as Party)
  return { ...after, parties }
}
