import type { EquipSlot, ItemType } from '@ro-idle/game-data'
import type { GameData } from '../data/game-data.ts'
import type { CharacterId, EquipmentPiece, GameState, ItemInstanceId, Storage } from '../state/types.ts'

/**
 * What the storage screen asks for. `types` and `slot` of null mean "any". `onlyUnique` keeps only equipment pieces
 * (the things that are one of a kind, with a refine and cards of their own). `slot` matches items worn in that place
 * (for a card: the kind of equipment it goes into). `refine` and `slots`, when set, keep only pieces with that refine
 * ("+4") or that many card slots ("[3]"). `descending` turns the main key round; ties always run the same way:
 * name A to Z, the highest refine first, item id, then piece number (sorting by id: piece number only).
 */
export type StorageQuery = {
  text: string
  types: ItemType[] | null
  slot: EquipSlot | null
  onlyUnique: boolean
  sort: 'name' | 'amount' | 'type' | 'value' | 'id'
  descending: boolean
  refine?: number | null
  slots?: number | null
}

export type StorageRow =
  | { kind: 'stack'; itemId: number; amount: number }
  | { kind: 'piece'; piece: EquipmentPiece; wornBy: CharacterId | null }

type Keyed = { row: StorageRow; itemId: number; name: string; amount: number; type: string; value: number; refine: number; pieceNo: number }

/** Number part of a piece id (`i12` is 12); pieces made by the game always have one. */
function pieceNumber(id: ItemInstanceId): number {
  const n = Number(id.slice(1))
  return Number.isFinite(n) ? n : 0
}

/**
 * The rows of the shared storage that match a query, in the order asked for. `characters` is `state.characters`:
 * it is only used to say who wears each piece (`wornBy`). Pure; it reads every stack and piece once, so the cost
 * is linear in the storage size plus the sort.
 */
export function queryStorage(
  storage: Storage,
  data: GameData,
  query: StorageQuery,
  characters: GameState['characters'] = {}
): StorageRow[] {
  const text = query.text.trim().toLowerCase()
  const names = new Map<number, string>()
  const nameOf = (itemId: number): string => {
    let name = names.get(itemId)
    if (name === undefined) {
      name = (data.item(itemId)?.name ?? `#${itemId}`).toLowerCase()
      names.set(itemId, name)
    }
    return name
  }

  const wearers = new Map<ItemInstanceId, CharacterId>()
  for (const id in characters) {
    const equipment = characters[id]?.equipment
    if (equipment === undefined) continue
    for (const pieceId of Object.values(equipment)) if (pieceId !== undefined) wearers.set(pieceId, id)
  }

  const typeSet = query.types === null ? null : new Set<string>(query.types)
  const refine = query.refine ?? null
  const slots = query.slots ?? null
  const piecesOnly = query.onlyUnique || refine !== null || slots !== null
  const keyed: Keyed[] = []
  const accepts = (itemId: number, cardText: (() => boolean) | null): boolean => {
    const item = data.item(itemId)
    if (typeSet !== null && (item === undefined || !typeSet.has(item.type))) return false
    if (query.slot !== null && (item === undefined || !item.slotsWorn.includes(query.slot))) return false
    if (text === '') return true
    return nameOf(itemId).includes(text) || (cardText !== null && cardText())
  }

  if (!piecesOnly) {
    for (const key in storage.stacks) {
      const itemId = Number(key)
      const amount = storage.stacks[itemId] ?? 0
      if (amount <= 0 || !accepts(itemId, null)) continue
      const item = data.item(itemId)
      keyed.push({ row: { kind: 'stack', itemId, amount }, itemId, name: nameOf(itemId), amount, type: item?.type ?? '', value: item?.sell ?? 0, refine: 0, pieceNo: 0 })
    }
  }
  for (const id in storage.pieces) {
    const piece = storage.pieces[id]
    if (piece === undefined) continue
    if (refine !== null && piece.refine !== refine) continue
    if (slots !== null && (data.item(piece.itemId)?.slots ?? 0) !== slots) continue
    if (!accepts(piece.itemId, () => piece.cards.some((card) => nameOf(card).includes(text)))) continue
    const item = data.item(piece.itemId)
    keyed.push({
      row: { kind: 'piece', piece, wornBy: wearers.get(piece.id) ?? null },
      itemId: piece.itemId,
      name: nameOf(piece.itemId),
      amount: 1,
      type: item?.type ?? '',
      value: item?.sell ?? 0,
      refine: piece.refine,
      pieceNo: pieceNumber(piece.id)
    })
  }

  const byName = (a: Keyed, b: Keyed): number => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)
  const primary = (a: Keyed, b: Keyed): number => {
    switch (query.sort) {
      case 'name':
        return byName(a, b)
      case 'amount':
        return a.amount - b.amount
      case 'type':
        return a.type < b.type ? -1 : a.type > b.type ? 1 : 0
      case 'value':
        return a.value - b.value
      default:
        return a.itemId - b.itemId
    }
  }
  // Sorting by id is the storage's own order: item id, then piece number, nothing else.
  const ties =
    query.sort === 'id'
      ? (a: Keyed, b: Keyed): number => a.pieceNo - b.pieceNo
      : (a: Keyed, b: Keyed): number => byName(a, b) || b.refine - a.refine || a.itemId - b.itemId || a.pieceNo - b.pieceNo
  const sign = query.descending ? -1 : 1
  keyed.sort((a, b) => sign * primary(a, b) || ties(a, b))
  return keyed.map((entry) => entry.row)
}
