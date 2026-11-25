import { isUsableItem, itemsOnSale, ruleSupplies, type Character, type GameData, type GameState, type RestockRule } from '@ro-idle/game-core'

/** The most of one item a restock line may ask for. */
export const MAX_AMOUNT = 999

/** The step of the − and + buttons on an amount. */
export const AMOUNT_STEP = 10

export const clampAmount = (amount: number): number => (Number.isFinite(amount) ? Math.min(MAX_AMOUNT, Math.max(0, Math.trunc(amount))) : 0)

/** Sets how many of an item the restock list asks for, adding the line when the item is not on the list yet. */
export function withAmount(rules: readonly RestockRule[], itemId: number, amount: number): RestockRule[] {
  const clamped = clampAmount(amount)
  return rules.some((rule) => rule.itemId === itemId)
    ? rules.map((rule) => (rule.itemId === itemId ? { itemId, amount: clamped } : rule))
    : [...rules, { itemId, amount: clamped }]
}

export const withoutLine = (rules: readonly RestockRule[], itemId: number): RestockRule[] => rules.filter((rule) => rule.itemId !== itemId)

/** One line of the restock or carried list. */
export interface StockRow {
  itemId: number
  name: string
  amount: number
}

export function restockRows(character: Character, data: GameData): StockRow[] {
  return character.restock.map((line) => ({ itemId: line.itemId, name: data.item(line.itemId)?.name ?? `Item ${line.itemId}`, amount: line.amount }))
}

/** The restock list in one short line ("Red Potion ×20, Fly Wing ×5"), for a collapsed row. */
export function restockSummary(character: Character, data: GameData): string {
  const rows = restockRows(character, data)
  return rows.length === 0 ? 'Nothing listed' : rows.map((row) => `${row.name} ×${row.amount}`).join(', ')
}

/** A carried item and how many more the shared storage holds. */
export interface CarriedRow extends StockRow {
  inStorage: number
}

/** The healing items the character carries or could take from storage. */
export function carriedRows(character: Character, state: GameState, data: GameData): CarriedRow[] {
  const ids = new Set<number>([...Object.keys(character.carried).map(Number), ...Object.keys(state.account.storage.stacks).map(Number)])
  const rows: CarriedRow[] = []
  for (const itemId of ids) {
    const item = data.item(itemId)
    if (item === undefined || !isUsableItem(item)) continue
    rows.push({ itemId, name: item.name, amount: character.carried[itemId] ?? 0, inStorage: state.account.storage.stacks[itemId] ?? 0 })
  }
  return rows.sort((a, b) => a.name.localeCompare(b.name))
}

/** Healing items a shop sells that are not on the restock list yet: what "Add item" offers. */
export function restockCandidates(character: Character, data: GameData): StockRow[] {
  const listed = new Set(character.restock.map((line) => line.itemId))
  const rows: StockRow[] = []
  for (const itemId of itemsOnSale(data)) {
    const item = data.item(itemId)
    if (item !== undefined && !listed.has(itemId) && isUsableItem(item)) rows.push({ itemId, name: item.name, amount: 0 })
  }
  return rows.sort((a, b) => a.name.localeCompare(b.name))
}

/**
 * "What this character's rules use": items its skill and item rules consume (catalysts such as Blue Gemstone,
 * potions) that are not on the restock list yet, in the order the rules name them. Gemstones are left out when the
 * worn gear makes them free (Mistress card).
 */
export function ruleSuggestions(character: Character, data: GameData, state?: GameState): StockRow[] {
  const listed = new Set(character.restock.map((line) => line.itemId))
  const rows: StockRow[] = []
  for (const itemId of ruleSupplies(character, data, state)) {
    const item = data.item(itemId)
    if (item === undefined || listed.has(itemId) || item.type === 'Weapon' || item.type === 'Armor' || item.type === 'Ammo') continue
    rows.push({ itemId, name: item.name, amount: 0 })
  }
  return rows
}
