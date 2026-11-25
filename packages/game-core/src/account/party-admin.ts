import type { GameData } from '../data/game-data.ts'
import { characterOf, invalid, refuse, unknownCharacter } from '../engine/command-kit.ts'
import type { Command, CommandResult } from '../engine/command-types.ts'
import { openDraft, putCharacter, putParty } from '../engine/draft.ts'
import type { Draft } from '../engine/draft.ts'
import { writeBackPlayers } from '../engine/write-back.ts'
import { placeOf } from '../party/activity.ts'
import type { GameState, Party } from '../state/types.ts'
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
 * The party after its fight was given up with no reward: the fighters' live HP, SP and statuses are written back
 * to their characters first (leaving a fight heals nobody). A party that was looking for its next fight keeps
 * looking. Its measured rates (stage 4 Task 6) are thrown away by applyCommand, which sees the membership change.
 */
function withoutEncounter(draft: Draft, data: GameData, party: Party): Party {
  if (party.encounter === null) return party
  writeBackPlayers(draft, party.encounter)
  const activity =
    party.activity.kind === 'fighting'
      ? { kind: 'fighting' as const, nextEncounterAtMs: draft.state.clockMs + searchMs(data, party.location) }
      : party.activity
  return { ...party, activity, encounter: null }
}

/**
 * Stores a party that just lost `characterId`. Its fight is given up; a party left with no member does nothing:
 * idle, standing on the map it had reached, with no boss hunt (it would lock the boss from other parties).
 */
export function putPartyWithout(draft: Draft, data: GameData, party: Party, characterId: string): void {
  const ended = withoutEncounter(draft, data, party)
  const members = ended.members.filter((id) => id !== characterId)
  if (members.length > 0) {
    putParty(draft, { ...ended, members })
    return
  }
  // A dropped boss hunt points the party back at the map it was sent out from, as cancelBossHunt would.
  const targetMap = party.bossOrder != null ? party.bossOrder.thenMap : ended.targetMap
  putParty(draft, { ...ended, members, targetMap, location: placeOf(party, draft.state.clockMs), activity: { kind: 'idle' }, encounter: null, bossOrder: null })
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

export function disbandParty(state: GameState, command: DisbandParty): CommandResult {
  const party = partyOf(state, command.partyId)
  if (party === undefined) return unknownParty(state, command.partyId)
  const draft = openDraft(state)
  // Write back first so the members are stored with the HP and SP they had in the fight.
  if (party.encounter !== null) writeBackPlayers(draft, party.encounter)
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
  if ((target?.id ?? null) === character.partyId) return { state, error: null }
  // Stage 5 Task 14: a character waiting for its job change stays out of every party until it is done.
  if (target !== null && tuning.jobChangeAwayDuringWait && (character.jobChange ?? null) !== null) {
    return refuse(state, { kind: 'rule', rule: 'changingJob', message: `${character.name} is away for a job change.` })
  }
  if (target !== null && target.members.length >= tuning.maxPartyMembers) {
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
  if (target !== null) {
    const ended = withoutEncounter(draft, data, target)
    putParty(draft, { ...ended, members: [...ended.members, character.id] })
  }
  // Read after the write-backs: they may have changed the character's HP.
  const current = draft.state.characters[character.id] ?? character
  putCharacter(draft, { ...current, partyId: target === null ? null : target.id })
  return { state: draft.state, error: null }
}
