import { canHaveAutoSellRule, tuning, type AutoSellRule, type GameData, type StorageRow as CoreStorageRow } from '@ro-idle/game-core'
import type { StorageRow } from './storage-rows.ts'

/**
 * Stage 4 Task 8, the pure half of the auto-sell editor: which rows of the list can carry a rule, and the rule list
 * after "add a rule for everything this filter shows". The engine checks the list again (`setAutoSellRules`): a card,
 * equipment, a pet egg or an item NPCs do not buy is never sold by a rule.
 */

/** The item ids of the rows that may carry a rule: plain stacks that NPCs buy, each once, in the list's order. */
export function ruleCandidates(rows: readonly StorageRow[]): number[] {
  const ids: number[] = []
  const seen = new Set<number>()
  for (const row of rows) {
    if (row.pieceId !== undefined || row.sellEach <= 0 || !canHaveAutoSellRule(row.type) || seen.has(row.itemId)) continue
    seen.add(row.itemId)
    ids.push(row.itemId)
  }
  return ids
}

/**
 * `ruleCandidates` straight from `queryStorage` results, by item id only (no row, no price worked out): the stacks
 * NPCs buy whose type may carry a rule, each once, in the list's order.
 */
export function stackRuleCandidates(results: readonly CoreStorageRow[], data: GameData): number[] {
  const ids: number[] = []
  for (const result of results) {
    if (result.kind !== 'stack' || result.amount <= 0) continue
    const item = data.item(result.itemId)
    if (item === undefined || !item.trade.canSell || item.sell <= 0 || !canHaveAutoSellRule(item.type)) continue
    ids.push(result.itemId)
  }
  return ids
}

/** What `addRules` did: the new list, how many rules it added, and how many it left out at the rule cap. */
export interface AddedRules {
  rules: AutoSellRule[]
  added: number
  /** Items that would have had a rule but the list was full (`tuning.maxAutoSellRules`). */
  leftOut: number
}

/**
 * The rule list with one rule (keep `keep`) for each of `itemIds` that has none yet; the rules already there are kept
 * as they are. Stops at `tuning.maxAutoSellRules`, and says how many it left out.
 */
export function addRules(rules: readonly AutoSellRule[], itemIds: readonly number[], keep: number): AddedRules {
  const next = rules.map((rule) => ({ ...rule }))
  const named = new Set(next.map((rule) => rule.itemId))
  let added = 0
  let leftOut = 0
  for (const itemId of itemIds) {
    if (named.has(itemId)) continue
    named.add(itemId)
    if (next.length >= tuning.maxAutoSellRules) {
      leftOut++
      continue
    }
    next.push({ itemId, keep })
    added++
  }
  return { rules: next, added, leftOut }
}

/** The sentence after adding: the real number added, and the cap when it stopped some. */
export function addedText({ added, leftOut }: AddedRules): string {
  const made = added === 0 ? 'No rule added' : `Added ${added} ${added === 1 ? 'rule' : 'rules'}`
  return leftOut === 0 ? `${made}.` : `${made}; ${leftOut} left out: the list holds at most ${tuning.maxAutoSellRules} rules.`
}

const USABLE = new Set(['Healing', 'Usable', 'DelayConsume', 'Cash'])

/**
 * The warning before adding rules for a whole list, or null: which kinds of things the player may not mean to sell
 * (potions and other usable items, ammunition, crafting materials), and always on the All list.
 */
export function ruleWarning(itemIds: readonly number[], data: GameData, filterLabel: string): string | null {
  const kinds = new Set<string>()
  for (const itemId of itemIds) {
    const type = data.item(itemId)?.type
    if (type === undefined) continue
    if (USABLE.has(type)) kinds.add('potions and other usable items')
    else if (type === 'Ammo') kinds.add('ammunition')
    else kinds.add('materials and other loot')
  }
  if (kinds.size === 0) return null
  if (!kinds.has('potions and other usable items') && !kinds.has('ammunition') && filterLabel !== 'All') return null
  return `This sells future drops of ${[...kinds].join(', ')}.`
}

/** The rule list with one rule's keep changed. */
export function setKeep(rules: readonly AutoSellRule[], itemId: number, keep: number): AutoSellRule[] {
  return rules.map((rule) => (rule.itemId === itemId ? { itemId, keep } : { ...rule }))
}

/** The rule list without the rule for `itemId`. */
export function dropRule(rules: readonly AutoSellRule[], itemId: number): AutoSellRule[] {
  return rules.filter((rule) => rule.itemId !== itemId).map((rule) => ({ ...rule }))
}

/** "Jellopy: keep 100, sell the rest" - one rule in words. */
export function ruleText(rule: AutoSellRule, data: GameData): string {
  const name = data.item(rule.itemId)?.name ?? `Item ${rule.itemId}`
  return rule.keep === 0 ? `${name}: sell every one` : `${name}: keep ${rule.keep.toLocaleString('en-US')}, sell the rest`
}

/** A keep amount from what was typed: a whole number from 0 up, or null. */
export function parseKeep(text: string): number | null {
  const trimmed = text.trim()
  if (!/^\d{1,9}$/.test(trimmed)) return null
  const keep = Number(trimmed)
  return keep <= tuning.maxAutoSellKeep ? keep : null
}
