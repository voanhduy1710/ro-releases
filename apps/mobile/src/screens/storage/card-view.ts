import { effectNote, PARTS_IN_A_LIST } from './effect-note.ts'
import { compatibleCards, type EquipmentPiece, type GameData, type Storage } from '@ro-idle/game-core'

/** One card the storage holds that fits the piece (`compatibleCards`), with how many there are. */
export interface CardChoice {
  cardItemId: number
  name: string
  amount: number
  /** "×3 in storage". */
  subtitle: string
  /** What of the card does nothing in this version, short for the list; null when all of it works. */
  note: string | null
  /** The same with every part named, for the question before the card goes in. */
  fullNote: string | null
}

export function cardChoices(piece: EquipmentPiece, storage: Storage, data: GameData): CardChoice[] {
  return compatibleCards(piece, storage, data).map((cardItemId) => {
    const card = data.item(cardItemId)
    return {
      cardItemId,
      name: card?.name ?? `card ${cardItemId}`,
      amount: storage.stacks[cardItemId] ?? 0,
      subtitle: `×${(storage.stacks[cardItemId] ?? 0).toLocaleString('en-US')} in storage`,
      note: effectNote(card, data, PARTS_IN_A_LIST)?.text ?? null,
      fullNote: effectNote(card, data)?.text ?? null
    }
  })
}

/** The piece's slots in order: the card's name in a used one, null in a free one. */
export function slotLines(piece: EquipmentPiece, data: GameData): (string | null)[] {
  const slots = data.item(piece.itemId)?.slots ?? 0
  return Array.from({ length: Math.max(slots, piece.cards.length) }, (_, index) => {
    const id = piece.cards[index]
    return id === undefined ? null : (data.item(id)?.name ?? `card ${id}`)
  })
}
