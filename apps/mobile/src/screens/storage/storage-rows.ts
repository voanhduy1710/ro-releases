import { priceToBuy, priceToSell, itemsOnSale, type GameData, type GameState } from '@ro-idle/game-core'
import type { Item, ItemType } from '@ro-idle/game-data'

/** The filter tabs above the list. */
export type StorageFilter = 'all' | 'usable' | 'equipment' | 'cards' | 'etc'

export const FILTERS: readonly { key: StorageFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'usable', label: 'Usable' },
  { key: 'equipment', label: 'Equipment' },
  { key: 'cards', label: 'Cards' },
  { key: 'etc', label: 'Etc' }
]

/** What the list can be ordered by. Amount and sell value put the biggest first; the others run A to Z. */
export type StorageSort = 'name' | 'amount' | 'value' | 'type'

export const SORTS: readonly { key: StorageSort; label: string }[] = [
  { key: 'name', label: 'Name' },
  { key: 'amount', label: 'Amount' },
  { key: 'value', label: 'Sell value' },
  { key: 'type', label: 'Type' }
]

/** The sort after this one, for the button that cycles through them. */
export function nextSort(sort: StorageSort): StorageSort {
  const at = SORTS.findIndex((entry) => entry.key === sort)
  return (SORTS[(at + 1) % SORTS.length] ?? SORTS[0])!.key
}

/** One line of the list: a stack of plain items, or one piece of equipment. The key is stable while the row exists. */
export interface StorageRow {
  key: string
  itemId: number
  /** Set for a piece of equipment. */
  pieceId?: string
  /** "+4 Blade [3]". */
  name: string
  /** The plain name, for sorting and searching. */
  baseName: string
  amount: number
  refine: number
  cards: string[]
  type: ItemType
  filter: Exclude<StorageFilter, 'all'>
  /** What an NPC pays for one (0 when they do not buy it). */
  sellEach: number
  /** Worn by a character: it cannot be sold. */
  worn: boolean
  subtitle: string
}

/** Which filter tab an item belongs under. */
export function filterOf(type: ItemType): Exclude<StorageFilter, 'all'> {
  switch (type) {
    case 'Healing':
    case 'Usable':
    case 'DelayConsume':
    case 'Cash':
      return 'usable'
    case 'Weapon':
    case 'Armor':
    case 'PetArmor':
      return 'equipment'
    case 'Card':
      return 'cards'
    default:
      return 'etc'
  }
}

/** "Knife [3]": the name with its card slots, as the client writes it. */
function withSlots(item: Item): string {
  return item.slots > 0 ? `${item.name} [${item.slots}]` : item.name
}

function zeny(amount: number): string {
  return `${amount.toLocaleString('en-US')}z`
}

/** The ids of every piece some character wears, in order. The screen watches this as one string to know when to redo the rows. */
export function wornPieceIds(state: GameState): string[] {
  const ids: string[] = []
  for (const character of Object.values(state.characters)) {
    for (const pieceId of Object.values(character.equipment)) if (pieceId !== undefined) ids.push(pieceId)
  }
  return ids.sort()
}

/** Every stack and every piece in the shared storage, unfiltered, in a fixed order (by id), so keys and rows are stable. */
export function allRows(state: GameState, data: GameData): StorageRow[] {
  const rows: StorageRow[] = []
  for (const [id, amount] of Object.entries(state.account.storage.stacks)) {
    const item = data.item(Number(id))
    if (item === undefined || amount <= 0) continue
    const sellEach = priceToSell(state, data, item.id)
    rows.push({
      key: `s:${item.id}`,
      itemId: item.id,
      name: item.name,
      baseName: item.name,
      amount,
      refine: 0,
      cards: [],
      type: item.type,
      filter: filterOf(item.type),
      sellEach,
      worn: false,
      subtitle: `${sellEach > 0 ? `${zeny(sellEach)} each` : 'cannot be sold'} · weight ${item.weight / 10}`
    })
  }
  const worn = new Set(wornPieceIds(state))
  for (const piece of Object.values(state.account.storage.pieces)) {
    const item = data.item(piece.itemId)
    if (item === undefined) continue
    const cards = piece.cards.map((cardId) => data.item(cardId)?.name ?? `card ${cardId}`)
    const sellEach = priceToSell(state, data, item.id)
    const isWorn = worn.has(piece.id)
    rows.push({
      key: `p:${piece.id}`,
      itemId: item.id,
      pieceId: piece.id,
      name: `${piece.refine > 0 ? `+${piece.refine} ` : ''}${withSlots(item)}`,
      baseName: item.name,
      amount: 1,
      refine: piece.refine,
      cards,
      type: item.type,
      filter: filterOf(item.type),
      sellEach,
      worn: isWorn,
      subtitle: [isWorn ? 'worn' : null, cards.length > 0 ? cards.join(', ') : null, `${zeny(sellEach)}`].filter((part) => part !== null).join(' · ')
    })
  }
  return rows
}

const byName = (a: StorageRow, b: StorageRow): number => a.baseName.localeCompare(b.baseName) || b.refine - a.refine || a.key.localeCompare(b.key)

const compare: Record<StorageSort, (a: StorageRow, b: StorageRow) => number> = {
  name: byName,
  amount: (a, b) => b.amount - a.amount || byName(a, b),
  value: (a, b) => b.sellEach - a.sellEach || byName(a, b),
  type: (a, b) => a.type.localeCompare(b.type) || byName(a, b)
}

export interface StorageView {
  filter: StorageFilter
  sort: StorageSort
  query: string
  /** Turns the sort round (stage 4 Task 8's filter bar); left out: the sort's own direction. */
  reversed?: boolean
}

/** The rows of the Items tab: filtered by tab, narrowed by the search text (name or card name), and sorted. */
export function storageRows(rows: readonly StorageRow[], { filter, sort, query, reversed = false }: StorageView): StorageRow[] {
  const needle = query.trim().toLowerCase()
  const order = compare[sort]
  return rows
    .filter((row) => filter === 'all' || row.filter === filter)
    .filter((row) => needle === '' || row.name.toLowerCase().includes(needle) || row.cards.some((card) => card.toLowerCase().includes(needle)))
    .sort(reversed ? (a, b) => order(b, a) : order)
}

/** One line of the Shop tab. */
export interface ShopRow {
  key: string
  itemId: number
  name: string
  type: ItemType
  filter: Exclude<StorageFilter, 'all'>
  price: number
  subtitle: string
}

/** Everything some shop sells, with this account's price, filtered, searched and sorted by name. */
export function shopRows(state: GameState, data: GameData, { filter, query }: Pick<StorageView, 'filter' | 'query'>): ShopRow[] {
  const needle = query.trim().toLowerCase()
  const rows: ShopRow[] = []
  for (const itemId of itemsOnSale(data)) {
    const item = data.item(itemId)
    const price = priceToBuy(state, data, itemId)
    if (item === undefined || price === undefined) continue
    const kind = filterOf(item.type)
    if (filter !== 'all' && kind !== filter) continue
    if (needle !== '' && !item.name.toLowerCase().includes(needle)) continue
    rows.push({ key: `b:${itemId}`, itemId, name: item.name, type: item.type, filter: kind, price, subtitle: `${zeny(price)} · weight ${item.weight / 10}` })
  }
  return rows.sort((a, b) => a.name.localeCompare(b.name) || a.itemId - b.itemId)
}
