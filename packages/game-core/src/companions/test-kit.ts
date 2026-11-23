import type { GameData } from '../data/game-data.ts'
import { applyCommand } from '../engine/commands.ts'
import { createNewGame } from '../engine/new-game.ts'
import type { Character, GameState } from '../state/types.ts'
import type { Pet } from './types.ts'

/** For tests only: a new game with `count` characters (c1, c2 …), each in an idle party of its own. */
export function gameWith(data: GameData, count = 1, seed = 7): GameState {
  let state = createNewGame(seed)
  for (let n = 1; n <= count; n++) {
    const made = applyCommand(state, data, { kind: 'createCharacter', name: `Hero${n}`, gender: 'Female', hair: { style: 1, color: 0 } })
    if (made.error !== null) throw new Error(made.error.message)
    state = made.state
  }
  return state
}

/** For tests only: the state with a character changed. */
export function withCharacter(state: GameState, id: string, change: Partial<Character>): GameState {
  const character = state.characters[id]
  if (character === undefined) throw new Error(`no character ${id}`)
  return { ...state, characters: { ...state.characters, [id]: { ...character, ...change } } }
}

/** For tests only: the state with items in the shared storage and zeny in the purse set. */
export function withStorage(state: GameState, stacks: Record<number, number>, zeny = state.account.zeny): GameState {
  return { ...state, account: { ...state.account, zeny, storage: { ...state.account.storage, stacks: { ...state.account.storage.stacks, ...stacks } } } }
}

/** For tests only: a pet out with `ownerId`, hunger 100, its first hunger tick one delay after the clock. */
export function withPet(state: GameState, ownerId: string, pet: Partial<Pet> & { id: string; mobId: number }, delayMs = 60_000): GameState {
  const full: Pet = {
    name: 'Pet',
    intimacy: 250,
    hunger: 100,
    accessory: false,
    nextHungerAtMs: state.clockMs + delayMs,
    upkeepStopped: null,
    ...pet
  }
  const next = { ...state, account: { ...state.account, pets: { ...(state.account.pets ?? {}), [full.id]: full } } }
  return withCharacter(next, ownerId, { petId: full.id })
}
