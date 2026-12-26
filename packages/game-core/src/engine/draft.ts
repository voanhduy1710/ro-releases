import type { GameData } from '../data/game-data.ts'
import type { Character, EquipmentPiece, GameState, ItemInstanceId, Party } from '../state/types.ts'

/**
 * A game state being changed. `state` starts as a shallow copy of `base` that shares every part with it; a part
 * is copied the first time it is written (told by it still being the very object `base` holds), then changed in
 * place. So `base` is never changed, whatever was not touched stays the same object in the result, and a long
 * run does not copy the same record again for every change.
 */
export type Draft = { readonly base: GameState; state: GameState }

export function openDraft(base: GameState): Draft {
  return { base, state: { ...base } }
}

export function putCharacter(draft: Draft, character: Character): void {
  if (draft.state.characters === draft.base.characters) draft.state.characters = { ...draft.base.characters }
  draft.state.characters[character.id] = character
}

export function putParty(draft: Draft, party: Party): void {
  if (draft.state.parties === draft.base.parties) draft.state.parties = { ...draft.base.parties }
  draft.state.parties[party.id] = party
}

/** The draft's own storage object, copied from the base on first use. */
function ownStorage(draft: Draft): GameState['account']['storage'] {
  const base = draft.base.account
  if (draft.state.account === base) draft.state.account = { ...base }
  if (draft.state.account.storage === base.storage) draft.state.account.storage = { ...base.storage }
  return draft.state.account.storage
}

/** Takes zeny out of the shared purse. The caller has checked that it is there. */
export function takeZeny(draft: Draft, amount: number): void {
  if (draft.state.account === draft.base.account) draft.state.account = { ...draft.base.account }
  draft.state.account.zeny -= amount
}

/** Puts zeny into the shared purse. */
export function giveZeny(draft: Draft, amount: number): void {
  takeZeny(draft, -amount)
}

/** Takes a piece of equipment out of the shared storage for good. The caller has checked that nobody wears it. */
export function removePiece(draft: Draft, pieceId: ItemInstanceId): void {
  const storage = ownStorage(draft)
  if (storage.pieces === draft.base.account.storage.pieces) storage.pieces = { ...storage.pieces }
  delete storage.pieces[pieceId]
}

/** Puts a changed piece of equipment (a new object, same id) into the shared storage in place of the old one. */
export function putPiece(draft: Draft, piece: EquipmentPiece): void {
  const storage = ownStorage(draft)
  if (storage.pieces === draft.base.account.storage.pieces) storage.pieces = { ...storage.pieces }
  storage.pieces[piece.id] = piece
}

/**
 * Changes how many of a plain item sit in the shared storage by `change` (negative to take some out). An item
 * that reaches 0 leaves the list. The caller has checked that enough are there.
 */
export function changeStack(draft: Draft, itemId: number, change: number): void {
  const storage = ownStorage(draft)
  if (storage.stacks === draft.base.account.storage.stacks) storage.stacks = { ...storage.stacks }
  const amount = (storage.stacks[itemId] ?? 0) + change
  if (amount > 0) storage.stacks[itemId] = amount
  else delete storage.stacks[itemId]
}

const NO_PIECES: readonly ItemInstanceId[] = []

/** Weapons and armour are kept one by one, because each can be refined and carded; everything else is counted. */
export function isEquipment(data: GameData, itemId: number): boolean {
  const type = data.item(itemId)?.type
  return type === 'Weapon' || type === 'Armor'
}

/**
 * Puts items into the shared storage. Equipment becomes one `EquipmentPiece` per item, each with a fresh id from
 * `nextIds`; anything else is added to its stack. Returns the ids of the pieces made (none for stacked items).
 */
export function storeItem(
  draft: Draft,
  data: GameData,
  itemId: number,
  amount: number,
  refine = 0,
  cards: readonly number[] = []
): readonly ItemInstanceId[] {
  const storage = ownStorage(draft)
  const base = draft.base.account.storage
  if (!isEquipment(data, itemId)) {
    if (storage.stacks === base.stacks) storage.stacks = { ...base.stacks }
    storage.stacks[itemId] = (storage.stacks[itemId] ?? 0) + amount
    return NO_PIECES
  }

  if (storage.pieces === base.pieces) storage.pieces = { ...base.pieces }
  if (draft.state.nextIds === draft.base.nextIds) draft.state.nextIds = { ...draft.base.nextIds }
  const made: ItemInstanceId[] = []
  for (let n = 0; n < amount; n++) {
    const piece: EquipmentPiece = { id: `i${draft.state.nextIds.piece++}`, itemId, refine, cards: [...cards] }
    storage.pieces[piece.id] = piece
    made.push(piece.id)
  }
  return made
}
