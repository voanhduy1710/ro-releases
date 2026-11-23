import { stillWearable } from '../character/job-change.ts'
import type { GameData } from '../data/game-data.ts'
import { withFullHpSp } from '../derive/hp-sp.ts'
import type { GameEvent } from '../fight/events.ts'
import { HIGH_NOVICE, jobChangeRow } from '../jobs/job-change-table.ts'
import { freePieces, jobChangeRefusal, leadsTo, reborn, withQuestSkills } from '../jobs/job-change.ts'
import type { Character, CharacterId, GameState, Party } from '../state/types.ts'
import { tuning } from '../tuning.ts'
import { characterOf, putChangedCharacter, refuse, unknownCharacter } from './command-kit.ts'
import type { Command, CommandResult } from './command-types.ts'
import { changeStack, openDraft, putCharacter, putParty, removePiece, takeZeny } from './draft.ts'
import type { Draft } from './draft.ts'
import { playerFighter } from './fighter.ts'
import { writeBackPlayers } from './write-back.ts'

/** The job change quests (plan Task 14): hand in, pay, wait in game time, change. */

export function startJobChange(state: GameState, data: GameData, command: Extract<Command, { kind: 'startJobChange' }>): CommandResult {
  if (command.toJob === HIGH_NOVICE) {
    return refuse(state, { kind: 'rule', rule: 'useRebirth', message: 'High Novice is reached by Rebirth.' })
  }
  return begin(state, data, command.characterId, command.toJob)
}

export function rebirth(state: GameState, data: GameData, command: Extract<Command, { kind: 'rebirth' }>): CommandResult {
  return begin(state, data, command.characterId, HIGH_NOVICE)
}

function begin(state: GameState, data: GameData, characterId: CharacterId, toJob: string): CommandResult {
  const character = characterOf(state, characterId)
  if (character === undefined) return unknownCharacter(state, characterId)
  const refusal = jobChangeRefusal(character, toJob, state, data)
  if (refusal !== null) return refuse(state, refusal)
  const row = jobChangeRow(toJob)
  if (row === undefined) return refuse(state, { kind: 'unknownJob', job: toJob, message: `There is no job ${toJob}.` })
  // A change with no wait happens at once and fills HP and SP; not in the middle of a fight (builder's call).
  const party = character.partyId === null ? undefined : state.parties[character.partyId]
  if (row.waitMs === 0 && party?.encounter != null) {
    return refuse(state, { kind: 'rule', rule: 'inFight', message: `${character.name} is in a fight; change jobs between fights.` })
  }

  // Items from the shared storage, zeny from the purse, when the change starts (plan Task 14).
  const draft = openDraft(state)
  for (const need of row.items) {
    const type = data.item(need.itemId)?.type
    if (type === 'Weapon' || type === 'Armor') for (const pieceId of freePieces(draft.state, need.itemId).slice(0, need.amount)) removePiece(draft, pieceId)
    else changeStack(draft, need.itemId, -need.amount)
  }
  if (row.zeny > 0) takeZeny(draft, row.zeny)

  const now = state.clockMs
  const readyAtMs = now + row.waitMs
  const events: GameEvent[] = [{ kind: 'jobChangeStarted', atMs: now, characterId: character.id, job: toJob, readyAtMs }]
  if (row.waitMs === 0) {
    events.push(finish(draft, data, character.id, toJob, now))
  } else {
    putCharacter(draft, { ...character, jobChange: { toJob, readyAtMs } })
    if (tuning.jobChangeAwayDuringWait) leaveParty(draft, character.id)
  }
  return { state: draft.state, error: null, events }
}

function dropParty(draft: Draft, partyId: string): void {
  if (draft.state.parties === draft.base.parties) draft.state.parties = { ...draft.base.parties }
  delete draft.state.parties[partyId]
}

/**
 * The character leaves its party for the wait (`jobChangeAwayDuringWait`). A fight in progress is given up without
 * reward, as `setPartyMap` gives one up; the others go on looking for the next monster. A party left with nobody is
 * dissolved; the character gets a party of its own when the wait ends.
 */
function leaveParty(draft: Draft, characterId: CharacterId): void {
  const character = draft.state.characters[characterId]
  if (character === undefined || character.partyId === null) return
  const party = draft.state.parties[character.partyId]
  if (party !== undefined) {
    if (party.encounter !== null) writeBackPlayers(draft, party.encounter)
    const members = party.members.filter((id) => id !== characterId)
    if (members.length === 0) dropParty(draft, party.id)
    else {
      const activity = party.encounter !== null && party.activity.kind === 'fighting' ? { kind: 'fighting' as const, nextEncounterAtMs: draft.state.clockMs } : party.activity
      putParty(draft, { ...party, members, encounter: null, activity })
    }
  }
  putCharacter(draft, { ...(draft.state.characters[characterId] as Character), partyId: null })
}

/** A party of one for a character that comes back from its wait, idle in the starting town, as a new character's. */
function ownParty(draft: Draft, character: Character): Character {
  const partyId = `p${draft.state.nextIds.party}`
  draft.state.nextIds = { ...draft.state.nextIds, party: draft.state.nextIds.party + 1 }
  const party: Party = {
    id: partyId,
    name: character.name,
    members: [character.id],
    targetMap: null,
    town: tuning.startingTown,
    location: tuning.startingTown,
    activity: { kind: 'idle' },
    encounter: null,
    wipeStreak: 0
  }
  putParty(draft, party)
  return { ...character, partyId }
}

/** Makes the change: the new job at job level 1 with its quest skills, or Rebirth; HP and SP full. */
function finish(draft: Draft, data: GameData, characterId: CharacterId, toJob: string, atMs: number): GameEvent {
  const character = draft.state.characters[characterId] as Character
  let changed: Character
  if (toJob === HIGH_NOVICE) {
    for (const [itemId, amount] of Object.entries(character.carried)) if (amount > 0) changeStack(draft, Number(itemId), amount)
    changed = reborn(character, data)
  } else {
    const moved: Character = { ...character, job: toJob, jobLevel: 1, jobExp: 0, jobChange: null }
    changed = withQuestSkills({ ...moved, equipment: stillWearable(moved, draft.state, data) }, data)
  }
  if (changed.partyId === null) changed = ownParty(draft, changed)
  putChangedCharacter(draft, data, withFullHpSp(changed, playerFighter(changed, draft.state, data)))
  return { kind: 'jobChanged', atMs, characterId, job: toJob }
}

/**
 * Ends every job change due by `untilMs`, earliest first (ties by character id), so the result does not depend on
 * how time is sliced. A waiting character is in no party, so nothing else depends on the exact moment. Returns the
 * very state given when nothing is due.
 */
export function finishJobChanges(state: GameState, data: GameData, untilMs: number, events: GameEvent[] | null): GameState {
  let due: Character[] | undefined
  for (const character of Object.values(state.characters)) {
    const change = character.jobChange ?? null
    if (change !== null && change.readyAtMs <= untilMs) (due ??= []).push(character)
  }
  if (due === undefined) return state
  const at = (character: Character): number => character.jobChange?.readyAtMs ?? 0
  due.sort((a, b) => at(a) - at(b) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  const draft = openDraft(state)
  for (const character of due) {
    const toJob = character.jobChange?.toJob ?? character.job
    if (leadsTo(character, toJob, data)) {
      // Not `events?.push(finish(...))`: optional chaining would skip the change itself when no events are kept.
      const event = finish(draft, data, character.id, toJob, at(character))
      events?.push(event)
      continue
    }
    // A save named a change that does not fit this character (no such row, another path): it is dropped, and the
    // character comes back as it was. What it handed in is not returned (the save does not say what that was).
    const dropped: Character = { ...character, jobChange: null }
    putChangedCharacter(draft, data, dropped.partyId === null ? ownParty(draft, dropped) : dropped)
  }
  return draft.state
}

/**
 * A loaded save in which a waiting character is still in a party (written with `jobChangeAwayDuringWait` off, or
 * edited by hand): the character leaves it as `startJobChange` makes it leave, a fight in progress included.
 * Returns the very state given when there is nothing to do, so it is idempotent.
 */
export function detachWaitingCharacters(state: GameState): GameState {
  if (!tuning.jobChangeAwayDuringWait) return state
  let draft: Draft | undefined
  for (const character of Object.values(state.characters)) {
    if ((character.jobChange ?? null) === null || character.partyId === null) continue
    draft ??= openDraft(state)
    leaveParty(draft, character.id)
  }
  return draft === undefined ? state : draft.state
}
