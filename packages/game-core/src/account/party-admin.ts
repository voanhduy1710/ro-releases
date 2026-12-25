import type { GameEvent } from '../fight/events.ts'
import type { GameData } from '../data/game-data.ts'
import { characterOf, invalid, refuse, unknownCharacter } from '../engine/command-kit.ts'
import type { Command, CommandResult } from '../engine/command-types.ts'
import { openDraft, putCharacter, putParty } from '../engine/draft.ts'
import type { Draft } from '../engine/draft.ts'
import { writeBackPlayers } from '../engine/write-back.ts'
import { backgroundSeed, isRateFighting, SEED_PURPOSE, withoutRates, withOwedZenyPaid } from '../background/rates.ts'
import { afterBossFight } from '../bosses/hunt.ts'
import { worldOver } from '../engine/fight-world.ts'
import { playerFighter } from '../engine/fighter.ts'
import type { PartyRun } from '../engine/party-run.ts'
import { reportDeath } from '../fight/damage.ts'
import { openEncounter, startEncounter } from '../fight/encounter.ts'
import type { FightStep } from '../fight/world.ts'
import { settlePartyRewards } from '../background/apply.ts'
import { wipeParty, withoutStreak } from '../party/wipe.ts'
import { createRng } from '../rng.ts'
import type { CharacterId, Combatant, GameState, JobChangePartySnapshot, Party, PartyId } from '../state/types.ts'
import { tuning } from '../tuning.ts'
import { searchMs } from '../world/crowding.ts'

/** Commands that make, name, fill and break up parties. A character is in at most one party. */

type CreateParty = Extract<Command, { kind: 'createParty' }>
type RenameParty = Extract<Command, { kind: 'renameParty' }>
type DisbandParty = Extract<Command, { kind: 'disbandParty' }>
type AssignToParty = Extract<Command, { kind: 'assignToParty' }>

/** The party a command names, or undefined. Only the state's own entries count. */
function partyOf(state: GameState, partyId: unknown): Party | undefined {
  if (typeof partyId !== 'string' || !Object.hasOwn(state.parties, partyId)) return undefined
  return state.parties[partyId]
}

function unknownParty(state: GameState, partyId: unknown): CommandResult {
  const shown = String(partyId)
  return refuse(state, { kind: 'unknownParty', partyId: shown, message: `There is no party ${shown}.` })
}

function validName(name: unknown): string | null {
  const trimmed = typeof name === 'string' ? name.trim() : ''
  return trimmed.length === 0 || trimmed.length > tuning.maxNameLength ? null : trimmed
}

/** Takes a party out of the draft for good. */
function removeParty(draft: Draft, partyId: string): void {
  if (draft.state.parties === draft.base.parties) draft.state.parties = { ...draft.base.parties }
  delete draft.state.parties[partyId]
}

/**
 * Owner decision L3 (2026-11-25): a member leaving (moved out, deleted, away for a job change) or the party being
 * disbanded while it is in a fight (and, owner decision O2, the party sent elsewhere) loses that fight, with the very result of losing it. Joining does not (owner answer
 * 2026-11-30, `assignToParty`). The result: every member still standing dies (death penalty, pet intimacy, the statuses death ends, its
 * companions leave as for any dead owner: `reportDeath`, `FightWorld.died`, `FightWorld.companions`), the fighters
 * go back to their characters, a boss already killed in the fight still ends the hunt (`afterBossFight`), and the
 * party wipes (`wipeParty`: in its town at once, served there, the wipe streak grows). Kills already paid stay paid;
 * nothing else is paid. Before this a member leaving gave the fight up with no reward and no death, a free way out of
 * a fight going badly. A member that joined during the fight is not in it: it pays nothing, but goes to town with the
 * party.
 *
 * In a fight means a live encounter (a watched party, or one finished blow by blow in the background), or a party
 * fighting by measured rates at a moment the rates put it inside a fight: it is in one for the share `fightShare` of
 * its time on the map, so one draw of the party's own random source for this moment (`SEED_PURPOSE.membership`)
 * says whether it is, as a watched party may be between fights. A party whose rates a command threw away (a join,
 * rename, equip, restock...; measured again at the next `advance`) draws with the share of those last rates
 * (`PartyBackground.lastFight`, owner decision O3 2026-11-30), so dropping the rates first is no way out; only the
 * members those rates were measured with die (a newcomer since then was not in that fight). A party
 * looking for its next monster, or one never measured, is not in a fight and is given back as it was;
 * `applyCommand` throws its rates away as before.
 *
 * Owner decision O2 (2026-11-30): sending the party to another map or home (`setPartyMap`, `map: null` included) and
 * starting or calling off a boss hunt that moves it (`huntBoss`, `cancelBossHunt`, bosses/hunt.ts `sendParty`) in a
 * fight lose it the same way; the party then sets out from its town once served.
 *
 * Rates: what the open chunk paid up to now stays (`withoutRates` closes it where it was paid to, with the bag's old
 * scale), and the bag's scale is dropped because the town fills the bags again, as a background wipe does
 * (background/apply.ts `finishChunk`). The wipe is not counted in the wipe evidence or the rates' deaths:
 * `withoutRates` drops both for the changed party, as `applyCommand` would.
 */
export function loseFightOnChange(draft: Draft, data: GameData, party: Party): Party {
  const atMs = draft.state.clockMs
  if (party.encounter === null && !(party.members.length > 0 && isRateFighting(party) && inFightByRates(party, atMs))) return party
  // By rates: the members the rates were measured with (owner decision O3: after they were thrown away, those of
  // `lastFight`; a member who joined since is not in the fight). None of them left standing: no fight to lose.
  const fighters = party.encounter !== null ? [] : standingFighters(draft, data, party)
  if (party.encounter === null && fighters.length === 0) return party
  let lost: Party = party
  if (party.background !== undefined) {
    const settled = withoutRates(party)
    lost = { ...settled, background: { ...(settled.background ?? party.background), bagScale: null } }
  }
  const enc = party.encounter !== null ? openEncounter(party.encounter) : startEncounter(fighters, [], atMs, data)
  enc.nowMs = atMs
  const rng = createRng(draft.state.rngState)
  const world = worldOver(draft, data)
  const step: FightStep = { enc, rng, data, atMs, partyId: party.id, events: null, world }
  for (const fighter of enc.players) {
    if (fighter.kind !== 'player' || fighter.hp <= 0) continue
    fighter.hp = 0
    reportDeath(step, fighter)
  }
  if (step.companionsChanged === true) world.companions?.(step)
  writeBackPlayers(draft, enc)
  const partyRun: PartyRun = { party: { ...lost, encounter: null }, dueAt: atMs, events: null }
  afterBossFight({ draft, data, rng, world }, partyRun, enc, false, atMs)
  draft.state.rngState = rng.state()
  wipeParty(partyRun, atMs)
  return partyRun.party
}

/** Whether a party fighting by rates is inside a fight at `atMs` (see `loseFightOnChange`). Exported for tests. */
export function inFightByRates(party: Party, atMs: number): boolean {
  const bg = party.background
  // Owner decision O3 (2026-11-30): with its rates just thrown away by a command (a join, rename, equip, restock,
  // rule change...), the party is still on its map in the same fights; the share of its last rates stands in until
  // it is measured again, so dropping the rates first is no way out of the loss.
  const share = bg?.rates?.fightShare ?? bg?.lastFight?.share ?? 0
  if (bg === undefined || !(share > 0)) return false
  return createRng(backgroundSeed(bg.seed, party.id, atMs, SEED_PURPOSE.membership)).next() < share
}

/**
 * The standing members of a party fighting by rates as fighters, for the fight it loses: all of them while it has
 * rates (a join throws them away), otherwise those its last rates were measured with (`lastFight`, owner decision O3).
 */
function standingFighters(draft: Draft, data: GameData, party: Party): Combatant[] {
  const bg = party.background
  const fought = bg?.rates == null && bg?.lastFight !== undefined ? bg.lastFight.members : null
  const fighters: Combatant[] = []
  for (const id of party.members) {
    if (fought !== null && !fought.includes(id)) continue
    const character = draft.state.characters[id]
    if (character !== undefined && character.hp > 0) fighters.push(playerFighter(character, draft.state, data))
  }
  return fighters
}

/**
 * Stores a party that just lost `characterId`. A fight it was in is lost (`loseFightOnChange`, owner decision L3);
 * a party left with no member pays its pending shared rewards and is removed, including its hunt and background.
 */
export function putPartyWithout(draft: Draft, data: GameData, party: Party, characterId: string): void {
  const last = party.members.every((id) => id === characterId)
  const settled = last ? settlePartyRewards(draft, data, party) : party
  const ended = loseFightOnChange(draft, data, settled)
  const members = ended.members.filter((id) => id !== characterId)
  if (members.length > 0) {
    putParty(draft, { ...ended, members })
    return
  }
  removeParty(draft, party.id)
}

/** Whether a party has no room for one more member (`tuning.maxPartyMembers`). */
export function partyIsFull(party: Party): boolean {
  return party.members.length >= tuning.maxPartyMembers
}

/**
 * Puts a character in a party it is not in, which the caller has checked has room (`partyIsFull`); the character
 * must be in no party by now. Shared by `assignToParty` and a job change's return to its party (jobs/job-change.ts,
 * owner 2026-12-11), so the two cannot drift.
 *
 * Owner answer 2026-11-30: joining loses nothing. A fight the party is in runs on as it was, without the newcomer,
 * who fights from the next one (it gets no exp from this one: exp goes to the fighters alive at a kill). A party
 * fighting by rates is measured again with it from now: its rates are thrown away (`withoutRates`) and its wipe
 * streak is back at 0, as `applyCommand` does after any change of members (`invalidateRatesAfterCommand`,
 * `resetStreakAfterCommand`). Done here too so a join inside `advance`, where no command runs, ends the same; for a
 * command the second pass changes nothing. `events`: where to tell of zeny the party owed (`withOwedZenyPaid`).
 */
export function joinParty(draft: Draft, party: Party, characterId: CharacterId, events: GameEvent[] | null = null): void {
  putParty(draft, withOwedZenyPaid(draft, withoutStreak(withoutRates({ ...party, members: [...party.members, characterId] })), events))
  const character = draft.state.characters[characterId]
  if (character !== undefined) putCharacter(draft, { ...character, partyId: party.id })
}

/**
 * Owner 2026-12-11 (fix round 1): what a job change keeps of a party its character is the only member of, to make
 * it again when the wait ends (`recreateParty`): its id, name and the player's settings (map, town, where it is,
 * Kafra, roam, boss queue). The fight, rates, hunt and wipe streak are not kept.
 */
export function partySnapshot(party: Party): JobChangePartySnapshot {
  const snapshot: JobChangePartySnapshot = {
    id: party.id,
    name: party.name,
    targetMap: party.targetMap,
    town: party.town,
    location: party.location,
    useKafra: party.useKafra
  }
  if (party.roam != null) snapshot.roam = { ...party.roam, maps: [...party.roam.maps] }
  if (party.bossQueue != null) snapshot.bossQueue = { ...party.bossQueue, entries: party.bossQueue.entries.map((entry) => ({ ...entry })) }
  return snapshot
}

/**
 * Owner 2026-12-11 (fix round 1): makes a solo party again from its job change snapshot, with `characterId` as its
 * only member, and gives back its id. It keeps its old id, which is free (party ids are never used twice); a party
 * already under that id (only a hand-edited save) makes it take a new one from `nextIds`. It is placed straight on
 * its map (no trip, no Kafra fee) looking for monsters, or idle where it was when it had no map (a map the data
 * does not know counts as none: idle in its town). A roam starts a new round on that map (its timer and kill count
 * from now); a boss queue is kept but stopped, as the hunt it was on is gone, and the player starts it again.
 */
export function recreateParty(draft: Draft, data: GameData, snapshot: JobChangePartySnapshot, characterId: CharacterId): PartyId {
  const atMs = draft.state.clockMs
  let id: PartyId = snapshot.id
  if (Object.hasOwn(draft.state.parties, id)) {
    id = `p${draft.state.nextIds.party}`
    draft.state.nextIds = { ...draft.state.nextIds, party: draft.state.nextIds.party + 1 }
  }
  const map = snapshot.targetMap !== null && data.map(snapshot.targetMap) !== undefined ? snapshot.targetMap : null
  const party: Party = {
    id,
    name: snapshot.name,
    members: [characterId],
    targetMap: map,
    town: snapshot.town,
    location: map ?? (snapshot.targetMap === null ? snapshot.location : snapshot.town),
    activity: map === null ? { kind: 'idle' } : { kind: 'fighting', nextEncounterAtMs: atMs + searchMs(data, map) },
    encounter: null,
    wipeStreak: 0,
    useKafra: snapshot.useKafra
  }
  if (snapshot.roam != null) party.roam = { ...snapshot.roam, maps: [...snapshot.roam.maps], kills: 0, nextAtMs: atMs + snapshot.roam.every * 60_000 }
  if (snapshot.bossQueue != null) {
    const { waitUntilMs: _gone, ...queue } = snapshot.bossQueue
    party.bossQueue = { ...queue, entries: queue.entries.map((entry) => ({ ...entry })), active: false }
  }
  putParty(draft, party)
  const character = draft.state.characters[characterId]
  if (character !== undefined) putCharacter(draft, { ...character, partyId: id })
  return id
}

export function createParty(state: GameState, command: CreateParty): CommandResult {
  const name = validName(command.name)
  if (name === null) return invalid(state, 'name', `A name has 1 to ${tuning.maxNameLength} characters.`)
  const draft = openDraft(state)
  const id = `p${state.nextIds.party}`
  draft.state.nextIds = { ...state.nextIds, party: state.nextIds.party + 1 }
  putParty(draft, {
    id,
    name,
    members: [],
    targetMap: null,
    town: tuning.startingTown,
    location: tuning.startingTown,
    activity: { kind: 'idle' },
    encounter: null,
    wipeStreak: 0,
    useKafra: true
  })
  return { state: draft.state, error: null }
}

export function renameParty(state: GameState, command: RenameParty): CommandResult {
  const party = partyOf(state, command.partyId)
  if (party === undefined) return unknownParty(state, command.partyId)
  const name = validName(command.name)
  if (name === null) return invalid(state, 'name', `A name has 1 to ${tuning.maxNameLength} characters.`)
  const draft = openDraft(state)
  putParty(draft, { ...party, name })
  return { state: draft.state, error: null }
}

export function disbandParty(state: GameState, data: GameData, command: DisbandParty): CommandResult {
  const party = partyOf(state, command.partyId)
  if (party === undefined) return unknownParty(state, command.partyId)
  const draft = openDraft(state)
  // Owner decision L3: breaking up a party in a fight loses the fight like a member leaving it (otherwise
  // disbanding would be the free way out); the members are freed with what the loss left them (dead, penalty paid).
  loseFightOnChange(draft, data, settlePartyRewards(draft, data, party))
  for (const id of party.members) {
    const member = draft.state.characters[id]
    if (member !== undefined) putCharacter(draft, { ...member, partyId: null })
  }
  removeParty(draft, party.id)
  return { state: draft.state, error: null }
}

export function assignToParty(state: GameState, data: GameData, command: AssignToParty): CommandResult {
  const character = characterOf(state, command.characterId)
  if (character === undefined) return unknownCharacter(state, command.characterId)
  const target = command.partyId === null ? null : partyOf(state, command.partyId)
  if (target === undefined) return unknownParty(state, command.partyId)
  const waiting = character.jobChange ?? null
  // Owner 2026-12-11: a character waiting for its job change goes back to its party when done
  // (`JobChange.partyId`, and `party` for a solo party); putting it in no party meanwhile is the player keeping it
  // out, and only forgets that.
  if (target === null && waiting !== null && (waiting.partyId !== undefined || waiting.party !== undefined)) {
    const { partyId: _forgotten, party: _snapshot, ...kept } = waiting
    const draft = openDraft(state)
    putCharacter(draft, { ...character, jobChange: kept })
    return { state: draft.state, error: null }
  }
  if ((target?.id ?? null) === character.partyId) return { state, error: null }
  // Stage 5 Task 14: a character waiting for its job change stays out of every party until it is done (it goes back to its party when the wait ends).
  if (target !== null && tuning.jobChangeAwayDuringWait && waiting !== null) {
    return refuse(state, { kind: 'rule', rule: 'changingJob', message: `${character.name} is away for a job change.` })
  }
  if (target !== null && partyIsFull(target)) {
    return refuse(state, {
      kind: 'partyFull',
      partyId: target.id,
      max: tuning.maxPartyMembers,
      message: `${target.name} already has ${tuning.maxPartyMembers} members.`
    })
  }

  const draft = openDraft(state)
  const from = character.partyId === null ? undefined : state.parties[character.partyId]
  if (from !== undefined) putPartyWithout(draft, data, from, character.id)
  // Read after the lost fight: it may have changed the character's HP and exp.
  const current = draft.state.characters[character.id] ?? character
  putCharacter(draft, { ...current, partyId: null })
  // Joining loses nothing (owner answer 2026-11-30, `joinParty`).
  if (target !== null) joinParty(draft, target, character.id)
  return { state: draft.state, error: null }
}
