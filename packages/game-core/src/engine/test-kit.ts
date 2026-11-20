import type { Stat } from '@ro-idle/game-data'
import type { GameData } from '../data/game-data.ts'
import { itemId } from '../fight/test-kit.ts'
import type { Character, EquipmentPiece, GameState } from '../state/types.ts'
import type { Command } from './command-types.ts'
import { applyCommand } from './commands.ts'
import { createNewGame } from './new-game.ts'

/** For tests only: applies commands in turn and fails the test when one is refused. */
export function play(state: GameState, data: GameData, ...commands: Command[]): GameState {
  for (const command of commands) {
    const result = applyCommand(state, data, command)
    if (result.error !== null) throw new Error(`${command.kind} was refused: ${result.error.kind} - ${result.error.message}`)
    state = result.state
  }
  return state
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
  /** Internal item names; each is given by debug command and worn in its own place. */
  gear?: string[]
}

/** For tests only: adds a character built entirely through commands; returns the state and the character's id. */
export function addCharacter(state: GameState, data: GameData, build: Build): { state: GameState; id: string } {
  const id = `c${state.nextIds.character}`
  state = play(
    state,
    data,
    { kind: 'createCharacter', name: build.name ?? 'Tester', gender: 'Male', hair: { style: 1, color: 1 } },
    { kind: 'debugSetLevel', characterId: id, baseLevel: build.baseLevel, jobLevel: build.jobLevel, job: build.job }
  )
  for (const [stat, value] of Object.entries(build.stats ?? {}) as [Stat, number][]) {
    for (let at = 1; at < value; at++) state = play(state, data, { kind: 'raiseStat', characterId: id, stat })
  }
  for (const name of build.gear ?? []) {
    state = play(state, data, { kind: 'debugGiveItem', itemId: itemId(data, name) })
    state = play(state, data, { kind: 'equip', characterId: id, pieceId: pieceOf(state, data, name).id })
  }
  return { state, id }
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
