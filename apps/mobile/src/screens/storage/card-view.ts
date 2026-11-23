import { compatibleCards, type EquipmentPiece, type GameData, type Storage } from '@ro-idle/game-core'

/** One card the storage holds that fits the piece (`compatibleCards`), with how many there are. */
export interface CardChoice {
  cardItemId: number
  name: string
  amount: number
  /** "×3 in storage". */
  subtitle: string
}

export function cardChoices(piece: EquipmentPiece, storage: Storage, data: GameData): CardChoice[] {
  return compatibleCards(piece, storage, data).map((cardItemId) => {
    const card = data.item(cardItemId)
    return {
      cardItemId,
      name: card?.name ?? `card ${cardItemId}`,
      amount: storage.stacks[cardItemId] ?? 0,
      subtitle: `×${(storage.stacks[cardItemId] ?? 0).toLocaleString('en-US')} in storage`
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
