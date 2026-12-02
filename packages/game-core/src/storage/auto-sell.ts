import type { GameData } from '../data/game-data.ts'
import { changeStack, giveZeny } from '../engine/draft.ts'
import type { Draft } from '../engine/draft.ts'
import type { AutoSoldEvent } from '../fight/events.ts'
import { priceToSell } from '../shop/shop.ts'
import type { AutoSellRule } from '../state/types.ts'
import { hasValidKeep } from './auto-sell-rules.ts'

/**
 * Item types that can never carry an auto-sell rule (design 6.6, stage 4 Review Focus 4): equipment is kept one
 * piece at a time and may hold a refine or cards, a card is valuable in itself, and a pet's egg or armour does
 * not stack either. Only plain stacking items are left.
 */
const NEVER_BY_RULE: ReadonlySet<string> = new Set(['Weapon', 'Armor', 'Card', 'PetEgg', 'PetArmor'])

export function canHaveAutoSellRule(type: string): boolean {
  return !NEVER_BY_RULE.has(type)
}

/**
 * Called the moment a plain item enters the shared storage (a drop, a box opened): if a rule names the item and
 * the storage now holds more than `keep`, everything above `keep` is sold at what the `sell` command pays
 * (`priceToSell`, with the account's best Overcharge). Returns the `autoSold` event, or null when nothing was
 * sold. Equipment pieces and cards are never sold, whatever the rules say (the rule list cannot name them, and
 * this checks again in case a hand-edited save does).
 */
export function applyAutoSell(draft: Draft, data: GameData, itemId: number, atMs: number): AutoSoldEvent | null {
  const rules = draft.state.account.autoSellRules
  if (rules.length === 0) return null
  const rule: AutoSellRule | undefined = rules.find((entry) => entry.itemId === itemId)
  if (rule === undefined) return null
  const item = data.item(itemId)
  if (item === undefined || !canHaveAutoSellRule(item.type)) return null
  if (!hasValidKeep(rule)) return null
  const held = draft.state.account.storage.stacks[itemId] ?? 0
  const amount = Math.min(held - rule.keep, held)
  if (!Number.isSafeInteger(amount) || amount <= 0) return null
  const each = priceToSell(draft.state, data, itemId)
  if (each <= 0) return null
  const full = each * amount
  const zeny = draft.state.settings.bankZenyPercent === undefined ? full : Math.trunc(full * draft.state.settings.bankZenyPercent / 100)
  changeStack(draft, itemId, -amount)
  giveZeny(draft, zeny)
  return { kind: 'autoSold', atMs, itemId, amount, zeny }
}
