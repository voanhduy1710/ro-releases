import type { Amount, Item } from '@ro-idle/game-data'
import type { Command } from '@ro-idle/game-core'
import type { StorageRow } from './storage-rows.ts'

/** A whole number from what was typed, or null for anything else (empty, 0, negative, decimals, letters). */
export function parseAmount(text: string): number | null {
  const trimmed = text.trim()
  if (!/^\d{1,9}$/.test(trimmed)) return null
  const amount = Number(trimmed)
  return amount > 0 ? amount : null
}

/** The command that sells `amount` of a row: a stack by amount, a piece by id (one piece is always one). */
export function sellCommand(row: StorageRow, amount: number): Command {
  return row.pieceId !== undefined ? { kind: 'sell', pieceId: row.pieceId } : { kind: 'sell', itemId: row.itemId, amount }
}

export function buyCommand(itemId: number, amount: number): Command {
  return { kind: 'buy', itemId, amount }
}

/** Plain words for the number of an amount a healing effect gives: "45 to 65", "100", or null when it is a formula. */
function rangeText(amount: Amount): string | null {
  if (typeof amount === 'number') return amount === 0 ? null : String(amount)
  if (amount.kind === 'random' && typeof amount.min === 'number' && typeof amount.max === 'number') return `${amount.min} to ${amount.max}`
  return null
}

/** One cheap sentence about what an item does, or null when there is nothing simple to say. */
export function effectLine(item: Item): string | null {
  const parts: string[] = []
  for (const effect of item.effects) {
    if (effect.when !== undefined) return null
    if (effect.kind === 'itemHeal' || effect.kind === 'heal') {
      const hp = rangeText(effect.hp)
      const sp = rangeText(effect.sp)
      if (hp !== null) parts.push(`${hp} HP`)
      if (sp !== null) parts.push(`${sp} SP`)
    } else if (effect.kind === 'percentHeal') {
      const hp = rangeText(effect.hp)
      const sp = rangeText(effect.sp)
      if (hp !== null) parts.push(`${hp}% of max HP`)
      if (sp !== null) parts.push(`${sp}% of max SP`)
    }
  }
  if (parts.length > 0) return `Restores ${parts.join(' and ')}.`
  if (item.type === 'Weapon') return `Weapon: attack ${item.attack}${item.slots > 0 ? `, ${item.slots} card ${item.slots === 1 ? 'slot' : 'slots'}` : ''}.`
  if (item.type === 'Armor') return `Armor: defense ${item.defense}${item.slots > 0 ? `, ${item.slots} card ${item.slots === 1 ? 'slot' : 'slots'}` : ''}.`
  return null
}

/** The facts the popup lists: label and value pairs. */
export function itemFacts(item: Item, sellEach: number): { label: string; value: string }[] {
  return [
    { label: 'Type', value: item.type },
    { label: 'Weight', value: String(item.weight / 10) },
    { label: 'Sells for', value: sellEach > 0 ? `${sellEach.toLocaleString('en-US')}z` : 'not bought by NPCs' }
  ]
}
