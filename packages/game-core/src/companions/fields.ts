import type { Draft } from '../engine/draft.ts'
import type { Character, GameState } from '../state/types.ts'
import type { Homunculus, Mercenary, MercenaryLoyalty, MercenaryOrder, Pet, TameOrder } from './types.ts'

/**
 * The companion fields read with their defaults: a state made before stage 6 (or by `character/create.ts`, which
 * does not know them) leaves them out, and that reads as "none".
 */

const NO_PETS: Readonly<Record<string, Pet>> = Object.freeze({})
const NO_ORDERS: readonly TameOrder[] = Object.freeze([])
const NO_LOYALTY: Readonly<MercenaryLoyalty> = Object.freeze({ Archer: 0, Lancer: 0, Swordman: 0 })

export const petsOf = (state: GameState): Readonly<Record<string, Pet>> => state.account.pets ?? NO_PETS
export const tameOrdersOf = (state: GameState): readonly TameOrder[] => state.account.tameOrders ?? NO_ORDERS
export const petIdOf = (character: Character): string | null => character.petId ?? null
export const homunculusOf = (character: Character): Homunculus | null => character.homunculus ?? null
export const mercenaryOf = (character: Character): Mercenary | null => character.mercenary ?? null
export const mercenaryOrderOf = (character: Character): MercenaryOrder | null => character.mercenaryOrder ?? null
export const loyaltyOf = (character: Character): Readonly<MercenaryLoyalty> => character.mercenaryLoyalty ?? NO_LOYALTY

/** The pet out with the character, or null (none, or an id that leads nowhere). */
export function petOutWith(character: Character, state: GameState): Pet | null {
  const id = petIdOf(character)
  const pets = petsOf(state)
  return id !== null && Object.hasOwn(pets, id) ? (pets[id] ?? null) : null
}

/** The character a pet is out with (the first by id, should a damaged save name it twice), or undefined. */
export function ownerOfPet(state: GameState, petId: string): Character | undefined {
  for (const id of Object.keys(state.characters).sort()) {
    const character = state.characters[id]
    if (character !== undefined && petIdOf(character) === petId) return character
  }
  return undefined
}

/** Puts a changed pet (a new object, same id) into the draft's account. */
export function putPet(draft: Draft, pet: Pet): void {
  const base = draft.base.account
  if (draft.state.account === base) draft.state.account = { ...base }
  const account = draft.state.account
  if (account.pets === undefined || account.pets === base.pets) account.pets = { ...(account.pets ?? {}) }
  account.pets[pet.id] = pet
}

/** Replaces the draft's list of taming orders. */
export function putTameOrders(draft: Draft, orders: TameOrder[]): void {
  if (draft.state.account === draft.base.account) draft.state.account = { ...draft.base.account }
  draft.state.account.tameOrders = orders
}
