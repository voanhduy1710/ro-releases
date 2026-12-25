import type { Stat } from '@ro-idle/game-data'
import type { GameData } from '../data/game-data.ts'
import { startEncounter } from '../fight/encounter.ts'
import type { EncounterResult, GameEvent } from '../fight/events.ts'
import { stepEncounter } from '../fight/step.ts'
import { itemId, monsterOf } from '../fight/test-kit.ts'
import { createRng } from '../rng.ts'
import { engageRangeCells } from '../rules/skill-rules.ts'
import type { Character, Encounter, EquipmentPiece, GameState } from '../state/types.ts'
import { searchMs } from '../world/crowding.ts'
import { townOf } from '../world/town.ts'
import type { Command } from './command-types.ts'
import { applyCommand } from './commands.ts'
import { openDraft } from './draft.ts'
import { worldOver } from './fight-world.ts'
import { playerFighter } from './fighter.ts'
import { createNewGame } from './new-game.ts'

/**
 * For tests only: awaited once per round of a long loop, it lets the test worker's event loop run. A test that blocks
 * it for over a minute (one that takes 25 s alone can, on a busy PC) makes vitest's worker RPC time out ("Timeout
 * calling onTaskUpdate"), which fails `pnpm test` even though every test passed.
 */
export const yieldToWorker = (): Promise<void> => new Promise((resolve) => setImmediate(resolve))

/** For tests only: applies commands in turn and fails the test when one is refused. */
export function play(state: GameState, data: GameData, ...commands: Command[]): GameState {
  for (const command of commands) {
    const result = applyCommand(state, data, command)
    if (result.error !== null) throw new Error(`${command.kind} was refused: ${result.error.kind} - ${result.error.message}`)
    state = result.state
  }
  return state
}

/**
 * For tests of multi-character systems, construct an existing roster without testing its progression gate.
 * Temporarily qualify one character for each creation, then restore it byte for byte. Tests of creation itself
 * must use applyCommand/play instead. This is fixture setup only; it never changes production command rules.
 */
export function playRoster(state: GameState, data: GameData, ...commands: Command[]): GameState {
  for (const command of commands) {
    const first = Object.values(state.characters)[0]
    if (command.kind !== 'createCharacter' || first === undefined || Object.values(state.characters).some((c) => c.baseLevel >= 30)) {
      state = play(state, data, command)
      continue
    }
    const qualified = { ...state, characters: { ...state.characters, [first.id]: { ...first, baseLevel: 30 } } }
    const made = play(qualified, data, command)
    state = { ...made, characters: { ...made.characters, [first.id]: first } }
  }
  return state
}

/**
 * For tests only: a party put straight onto a map as if it had just arrived there, looking for its first monster.
 * Tests of fights use it to leave the trip from town out; tests of the trip send `setPartyMap`.
 */
export function farmAt(state: GameState, data: GameData, map: string, partyId = 'p1'): GameState {
  const party = state.parties[partyId]
  if (party === undefined) throw new Error(`no party ${partyId}`)
  const placed = {
    ...party,
    targetMap: map,
    location: map,
    town: townOf(data, map) ?? party.town,
    activity: { kind: 'fighting' as const, nextEncounterAtMs: state.clockMs + searchMs(data, map) },
    encounter: null
  }
  return { ...state, parties: { ...state.parties, [partyId]: placed } }
}

/** For tests only: a new game with the debug commands switched on. */
export function debugGame(seed = 1): GameState {
  const game = createNewGame(seed)
  return { ...game, settings: { ...game.settings, debug: true } }
}

/** For tests only: the newest piece of this item in the storage. */
export function pieceOf(state: GameState, data: GameData, aegisName: string): EquipmentPiece {
  const wanted = itemId(data, aegisName)
  const found = Object.values(state.account.storage.pieces).filter((piece) => piece.itemId === wanted).at(-1)
  if (found === undefined) throw new Error(`no ${aegisName} in the storage`)
  return found
}

export type Build = {
  name?: string
  job: string
  baseLevel: number
  jobLevel: number
  stats?: Partial<Record<Stat, number>>
  /** Defaults to Male; some gear and jobs are for female characters only. */
  gender?: 'Male' | 'Female'
  /** Internal item names; each is given by debug command and worn in its own place. */
  gear?: string[]
  /** Internal skill names to levels, set by debug command (no points, no prerequisites). */
  skills?: Record<string, number>
  /** Internal item names to amounts: given by debug command and carried. */
  carried?: Record<string, number>
  /** Internal name of the ammunition to use; unlocked by debug command first. */
  ammo?: string
}

/** For tests only: adds a character built entirely through commands; returns the state and the character's id. */
export function addCharacter(state: GameState, data: GameData, build: Build): { state: GameState; id: string } {
  const id = `c${state.nextIds.character}`
  state = playRoster(
    state,
    data,
    { kind: 'createCharacter', name: build.name ?? 'Tester', gender: build.gender ?? 'Male', hair: { style: 1, color: 1 } },
    { kind: 'debugSetLevel', characterId: id, baseLevel: build.baseLevel, jobLevel: build.jobLevel, job: build.job }
  )
  for (const [stat, value] of Object.entries(build.stats ?? {}) as [Stat, number][]) {
    for (let at = 1; at < value; at++) state = play(state, data, { kind: 'raiseStat', characterId: id, stat })
  }
  for (const name of build.gear ?? []) {
    state = play(state, data, { kind: 'debugGiveItem', itemId: itemId(data, name) })
    state = play(state, data, { kind: 'equip', characterId: id, pieceId: pieceOf(state, data, name).id })
  }
  for (const [name, level] of Object.entries(build.skills ?? {})) {
    state = play(state, data, { kind: 'debugSetSkill', characterId: id, skillId: skillId(data, name), level })
  }
  for (const [name, amount] of Object.entries(build.carried ?? {})) {
    const carriedId = itemId(data, name)
    state = play(
      state,
      data,
      { kind: 'debugGiveItem', itemId: carriedId, amount },
      { kind: 'carryItem', characterId: id, itemId: carriedId, amount }
    )
  }
  if (build.ammo !== undefined) {
    const ammoId = itemId(data, build.ammo)
    state = play(state, data, { kind: 'debugUnlockArrow', itemId: ammoId }, { kind: 'equipAmmo', characterId: id, itemId: ammoId })
  }
  // The debug changes above may have raised the maximum (a buff skill does not, but Owl's Eye and gear do).
  const built = characterIn(state, id)
  state = play(state, data, { kind: 'debugSetLevel', characterId: id, baseLevel: built.baseLevel, jobLevel: built.jobLevel })
  return { state, id }
}

/** For tests only: the id of a skill by its internal name; fails the test when the data has none. */
export function skillId(data: GameData, aegisName: string): number {
  const found = data.skillByName(aegisName)
  if (found === undefined) throw new Error(`no skill ${aegisName} in the test data`)
  return found.id
}

/** For tests only: a level 60 Knight with a Claymore, strong enough to farm `prt_fild08` without ever dying. */
export const KNIGHT: Build = {
  job: 'Knight',
  baseLevel: 60,
  jobLevel: 30,
  stats: { str: 50, agi: 30, vit: 20, dex: 20 },
  gear: ['Claymore']
}

export function characterIn(state: GameState, id: string): Character {
  const character = state.characters[id]
  if (character === undefined) throw new Error(`no character ${id}`)
  return character
}

/**
 * For tests only: character `c1` of the state fights one monster of this kind from the state's clock on, following
 * its rule list, for at most `forMs`. Gives the events, the encounter as it stands, how it ended, and the state
 * with what the fight changed outside the encounter (SP is in the encounter; zeny, carried items and statuses
 * are in the state).
 */
export function duel(
  state: GameState,
  data: GameData,
  mobId: number,
  forMs = 600_000,
  seed = 1
): { events: GameEvent[]; encounter: Encounter; result: EncounterResult; state: GameState } {
  const draft = openDraft(state)
  const character = characterIn(state, 'c1')
  const fighter = playerFighter(character, state, data)
  const engage = engageRangeCells(character, fighter, data)
  const player = engage > fighter.attackRangeCells ? { ...fighter, engageRangeCells: engage } : fighter
  const enc = startEncounter([player], [monsterOf(data, mobId)], state.clockMs, data)
  const stepped = stepEncounter(enc, state.clockMs + forMs, createRng(seed), data, { world: worldOver(draft, data), partyId: 'p1' })
  return { ...stepped, state: draft.state }
}

/** For tests only: the state with character `c1` changed as given, without any rule being asked. */
export function withCharacter(state: GameState, changes: Partial<Character>): GameState {
  return { ...state, characters: { ...state.characters, c1: { ...characterIn(state, 'c1'), ...changes } } }
}
