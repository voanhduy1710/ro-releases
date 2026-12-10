import type { Command } from '@ro-idle/game-core'
import { zeny, type StorageRow } from './storage-rows.ts'

/**
 * Selling many things at once from the Storage tab (owner 2026-12-01): pick rows, or pick everything the filter and
 * search show (optionally up to a price each), see the total, confirm once, and one `sellMany` sells it all.
 * Owner's safety rules: worn gear is never sold; refined or carded gear only with the extra tick.
 */

/** Why a row cannot be part of a sale now. */
export type SellBlock = 'worn' | 'notBought' | 'special'

/** Refined or carded: worth more than an NPC pays, so it needs the extra tick. */
export const isSpecial = (row: StorageRow): boolean => row.pieceId !== undefined && (row.refine > 0 || row.cards.length > 0)

export function sellBlock(row: StorageRow, refinedOrCarded: boolean): SellBlock | null {
  if (row.worn) return 'worn'
  if (row.sellEach <= 0) return 'notBought'
  if (isSpecial(row) && !refinedOrCarded) return 'special'
  return null
}

export interface SellPlan {
  stacks: { itemId: number; amount: number }[]
  pieceIds: string[]
  /** Items sold: every item of each stack, plus one per piece. */
  items: number
  zeny: number
  /** Selected rows left out, by why. */
  skipped: Record<SellBlock, number>
}

/** What a sale of the `selected` rows would sell and pay. Rows that cannot be sold are counted, not sold. */
export function sellPlan(rows: readonly StorageRow[], selected: ReadonlySet<string>, refinedOrCarded: boolean, quantities: Readonly<Record<string, number>> = {}): SellPlan {
  const plan: SellPlan = { stacks: [], pieceIds: [], items: 0, zeny: 0, skipped: { worn: 0, notBought: 0, special: 0 } }
  for (const row of rows) {
    if (!selected.has(row.key)) continue
    const block = sellBlock(row, refinedOrCarded)
    if (block !== null) {
      plan.skipped[block] += 1
      continue
    }
    const requested = quantities[row.key] ?? row.amount
    const amount = Number.isSafeInteger(requested) && requested > 0 ? Math.min(requested, row.amount) : 0
    if (amount === 0) continue
    if (row.pieceId === undefined) plan.stacks.push({ itemId: row.itemId, amount })
    else plan.pieceIds.push(row.pieceId)
    plan.items += amount
    plan.zeny += row.sellEach * amount
  }
  return plan
}

/**
 * A confirmed loot sale as it may go ahead now (Task 5.3 fix 2): per item the smaller of the confirmed amount and the
 * amount the fresh plan would sell, items the fresh plan no longer sells left out. Never more than the player
 * confirmed, never what a job keep or the ore rule protects now.
 */
export function boundedStacks(confirmed: readonly SellPlan['stacks'][number][], fresh: readonly SellPlan['stacks'][number][]): SellPlan['stacks'] {
  const now = new Map(fresh.map((stack) => [stack.itemId, stack.amount]))
  const stacks: SellPlan['stacks'] = []
  for (const stack of confirmed) {
    const amount = Math.min(stack.amount, now.get(stack.itemId) ?? 0)
    if (amount > 0) stacks.push({ itemId: stack.itemId, amount })
  }
  return stacks
}

/** The one command for a plan; null when it sells nothing. */
export function sellManyCommand(plan: SellPlan, refinedOrCarded: boolean): Command | null {
  if (plan.stacks.length + plan.pieceIds.length === 0) return null
  return { kind: 'sellMany', stacks: plan.stacks, pieceIds: plan.pieceIds, ...(refinedOrCarded && { refinedOrCarded: true }) }
}

/** Gear types: never loot, even as a stack row. */
const GEAR_TYPES: ReadonlySet<string> = new Set(['Weapon', 'Armor', 'ShadowGear'])

/** What a sale says when the items or prices moved after the confirm opened: nothing is sold. */
export const CHANGED_TEXT = 'The items or prices changed. Review and confirm again.'

/**
 * The one-tap "Sell loot" (Task 5.3, Review Focus 4): misc stacks an NPC buys. Pieces of gear (so every refined or
 * carded one) are never loot, nor gear-typed or card stacks, nor refine ores (`ores`, from `refineOres`). Of an item a
 * next job change asks for (`keep`, from `jobKeep`), only the amount above that is sold. Supplies the game takes from
 * storage (`supplies`, from `supplyKeep`: restock items, rule items, companion food, Embryo) are never loot.
 */
export function lootPlan(rows: readonly StorageRow[], keep: ReadonlyMap<number, number>, ores: ReadonlySet<number>, supplies: ReadonlySet<number>): SellPlan {
  const quantities: Record<string, number> = {}
  const loot = rows.filter((row) => {
    if (row.pieceId !== undefined || row.filter !== 'etc' || row.type === 'Card' || GEAR_TYPES.has(row.type)) return false
    if (ores.has(row.itemId) || supplies.has(row.itemId) || sellBlock(row, false) !== null) return false
    const excess = row.amount - (keep.get(row.itemId) ?? 0)
    quantities[row.key] = excess
    return excess > 0
  })
  return sellPlan(loot, new Set(loot.map((row) => row.key)), false, quantities)
}

/**
 * The confirm's warning when a manual sale takes what Sell loot would keep (fix F3): a stack whose sale leaves less
 * than its job keep (`keep`, from `jobKeep`: met or not, goal or not), or any supply the game takes from storage
 * (`supplies`, from `supplyKeep`). A warning only: the sale still goes ahead. Null when the sale takes none.
 */
export function jobWarning(rows: readonly StorageRow[], keep: ReadonlyMap<number, number>, supplies: ReadonlySet<number>, quantities: Readonly<Record<string, number>> = {}): string | null {
  const named: string[] = []
  const seen = new Set<string>()
  for (const row of rows) {
    if (row.pieceId !== undefined || seen.has(row.key) || sellBlock(row, true) !== null) continue
    const requested = quantities[row.key] ?? row.amount
    const sold = Number.isSafeInteger(requested) && requested > 0 ? Math.min(requested, row.amount) : 0
    if (sold === 0) continue
    const kept = keep.get(row.itemId) ?? 0
    const cutsKeep = kept > 0 && row.amount - sold < kept
    if (!cutsKeep && !supplies.has(row.itemId)) continue
    seen.add(row.key)
    named.push(kept > 0 ? `${row.baseName} (${kept.toLocaleString('en-US')})` : row.baseName)
  }
  return named.length === 0 ? null : `Kept for a job change or supplies: ${named.join(', ')}. They will be sold too.`
}

/**
 * The keys of every row that could be sold now and pays at most `maxEach` zeny each (null: any price): the "Select
 * all" of the rows the filter and search show. Worn and unbought rows are never picked; refined or carded ones only
 * with the tick.
 */
export function pickKeys(rows: readonly StorageRow[], maxEach: number | null, refinedOrCarded: boolean): string[] {
  return rows.filter((row) => sellBlock(row, refinedOrCarded) === null && (maxEach === null || row.sellEach <= maxEach)).map((row) => row.key)
}

/** "Up to … z each": empty is no limit; otherwise a whole number of 0 or more, else undefined (not acceptable). */
export function parseMaxEach(text: string): number | null | undefined {
  const trimmed = text.replace(/[,z\s]/g, '')
  if (trimmed === '') return null
  return /^\d{1,12}$/.test(trimmed) ? Number(trimmed) : undefined
}

const count = (n: number, one: string, many: string): string => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`

/** The confirm text: what goes, for how much, and what was left out and why. */
export function planText(plan: SellPlan): string {
  const parts: string[] = []
  if (plan.stacks.length > 0) parts.push(count(plan.stacks.length, 'stack', 'stacks'))
  if (plan.pieceIds.length > 0) parts.push(count(plan.pieceIds.length, 'piece of gear', 'pieces of gear'))
  const head = `Sell ${parts.join(' and ')} (${count(plan.items, 'item', 'items')}) for ${zeny(plan.zeny)}?`
  const left: string[] = []
  if (plan.skipped.worn > 0) left.push(`${plan.skipped.worn} worn`)
  if (plan.skipped.special > 0) left.push(`${plan.skipped.special} refined or carded`)
  if (plan.skipped.notBought > 0) left.push(`${plan.skipped.notBought} no NPC buys`)
  return left.length === 0 ? head : `${head} Kept: ${left.join(', ')}.`
}

/**
 * "Sell all of this item" for gear: the ids of every piece of `itemId` in the storage that nobody wears and that is
 * neither refined nor carded (those stay; they are sold one by one or with the tick in "Sell many").
 */
export function plainPiecesOf(pieces: Readonly<Record<string, { id: string; itemId: number; refine: number; cards: readonly number[] }>>, itemId: number, worn: ReadonlySet<string>): string[] {
  const ids: string[] = []
  for (const id in pieces) {
    const piece = pieces[id]!
    if (piece.itemId === itemId && piece.refine === 0 && piece.cards.length === 0 && !worn.has(piece.id)) ids.push(piece.id)
  }
  return ids
}
