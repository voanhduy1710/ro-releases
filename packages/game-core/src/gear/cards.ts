import type { Item } from '@ro-idle/game-data'
import type { GameData } from '../data/game-data.ts'
import type { Character, EquipmentPiece, GameState, Storage } from '../state/types.ts'
import type { Command, CommandError, CommandResult } from '../engine/command-types.ts'
import { invalid, isWhole, putChangedCharacter, refuse } from '../engine/command-kit.ts'
import { changeStack, openDraft, putPiece } from '../engine/draft.ts'

/**
 * Card slotting (stage 6 Task 2): `pc_insert_card` (pc.cpp:5596-5656). There is no chance of failure and, with
 * `tuning.cardRemoval` off, no way to take a card out again.
 */

type SlotCard = Extract<Command, { kind: 'slotCard' }>

/** Why a card does not go into a piece, or null when it does. */
type Misfit = 'notEquipment' | 'noSuchCard' | 'wrongSlot' | 'noFreeCardSlot'

/**
 * The fitting rule of `pc_insert_card`, for a piece and a card item that both exist. Left out of the reference's
 * checks, with reason:
 * - pc.cpp:5624 (`identify == 0`): every piece in this game is identified.
 * - pc.cpp:5626 (`itemdb_isspecial(card[0])`, forged, brewed and pet-egg items): no such piece exists here.
 * - pc.cpp:5634 (`equip != 0`, the piece must not be worn): this game has no inventory apart from the shared
 *   storage, worn pieces stay in it, and the plan (Review Focus 1) wants carding of worn pieces; builder's call.
 * - pc.cpp:5632 (a left- or right-only accessory card): the data has one `accessory` place for both sides,
 *   and every accessory card of db/pre-re is `Both_Accessory`, so the check can never refuse.
 */
function misfit(piece: EquipmentPiece, item: Item, card: Item): Misfit | null {
  // ref: pc.cpp:5620
  if (item.type !== 'Weapon' && item.type !== 'Armor') return 'notEquipment'
  // ref: pc.cpp:5622
  if (card.type !== 'Card') return 'noSuchCard'
  // ref: pc.cpp:5628 (`(item_eq->equip & item_card->equip) == 0`)
  if (!card.slotsWorn.some((slot) => item.slotsWorn.includes(slot))) return 'wrongSlot'
  // ref: pc.cpp:5630 (a shield card, `equip == EQP_SHIELD`, never goes into a weapon, two-handed ones included)
  if (item.type === 'Weapon' && card.slotsWorn.length === 1 && card.slotsWorn[0] === 'leftHand') return 'wrongSlot'
  // ref: pc.cpp:5637-5639 (the first empty one of `item_eq->slots` card places)
  if (piece.cards.length >= item.slots) return 'noFreeCardSlot'
  return null
}

/** The card item ids of the storage that fit this piece and for which it has a free slot, lowest id first. */
export function compatibleCards(piece: EquipmentPiece, storage: Storage, data: GameData): number[] {
  const item = data.item(piece.itemId)
  if (item === undefined) return []
  const fitting: number[] = []
  for (const key of Object.keys(storage.stacks)) {
    const cardItemId = Number(key)
    const card = data.item(cardItemId)
    if (card === undefined || (storage.stacks[cardItemId] ?? 0) <= 0) continue
    if (misfit(piece, item, card) === null) fitting.push(cardItemId)
  }
  return fitting.sort((a, b) => a - b)
}

/** The character wearing a piece, if any. */
function wearerOf(state: GameState, pieceId: string): Character | undefined {
  return Object.values(state.characters).find((character) => Object.values(character.equipment).includes(pieceId))
}

/**
 * The `slotCard` command: one card from the storage's stack goes into the piece's first free slot, for good. A
 * worn piece is carded where it is, and its wearer is worked out again, in a fight too (HP, SP and statuses kept).
 * Refused with `notInStorage` (no such piece), `notEquipment`, `noSuchCard` (the item is not a card),
 * `notEnoughInStorage` (a card the storage holds none of), `wrongSlot` or `noFreeCardSlot`.
 */
export function slotCard(state: GameState, data: GameData, command: SlotCard): CommandResult {
  const pieceId = command.pieceId
  const piece = typeof pieceId === 'string' && Object.hasOwn(state.account.storage.pieces, pieceId) ? state.account.storage.pieces[pieceId] : undefined
  if (piece === undefined) {
    return refuse(state, { kind: 'notInStorage', pieceId: String(pieceId), message: `Piece ${String(pieceId)} is not in the storage.` })
  }
  const cardItemId = command.cardItemId
  if (!isWhole(cardItemId, 1, Number.MAX_SAFE_INTEGER)) return invalid(state, 'cardItemId', 'A card is named by its item id.')
  const item = data.item(piece.itemId)
  const name = item?.name ?? `item ${piece.itemId}`
  if (item === undefined || (item.type !== 'Weapon' && item.type !== 'Armor')) {
    return refuse(state, { kind: 'notEquipment', itemId: piece.itemId, message: `${name} takes no cards.` })
  }
  const card = data.item(cardItemId)
  if (card === undefined || card.type !== 'Card') {
    return refuse(state, { kind: 'noSuchCard', cardItemId, message: `Item ${cardItemId} is not a card.` })
  }
  // ref: pc.cpp:5618-5619 (the card must be there)
  const have = state.account.storage.stacks[cardItemId] ?? 0
  if (have < 1) return refuse(state, { kind: 'notEnoughInStorage', itemId: cardItemId, have, message: `The storage has no ${card.name}.` })
  const reason = misfit(piece, item, card)
  if (reason !== null) return refuse(state, misfitError(reason, piece, item, card))

  const draft = openDraft(state)
  changeStack(draft, cardItemId, -1)
  putPiece(draft, { ...piece, cards: [...piece.cards, cardItemId] })
  const wearer = wearerOf(draft.state, piece.id)
  if (wearer !== undefined) {
    putChangedCharacter(draft, data, wearer)
    // The measured rates of the wearer's party are thrown away by applyCommand (stage 4 Task 6, invalidateRatesAfterCommand),
    // which sees the worn piece change.
  }
  return { state: draft.state, error: null, events: [{ kind: 'cardSlotted', atMs: state.clockMs, pieceId: piece.id, itemId: piece.itemId, cardItemId }] }
}

function misfitError(reason: Misfit, piece: EquipmentPiece, item: Item, card: Item): CommandError {
  switch (reason) {
    case 'notEquipment':
      return { kind: 'notEquipment', itemId: item.id, message: `${item.name} takes no cards.` }
    case 'noSuchCard':
      return { kind: 'noSuchCard', cardItemId: card.id, message: `${card.name} is not a card.` }
    case 'wrongSlot':
      return { kind: 'wrongSlot', pieceId: piece.id, cardItemId: card.id, message: `${card.name} does not go into ${item.name}.` }
    case 'noFreeCardSlot':
      return { kind: 'noFreeCardSlot', pieceId: piece.id, slots: item.slots, message: `${item.name} has no free card slot.` }
  }
}
