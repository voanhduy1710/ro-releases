import type { Mob } from '@ro-idle/game-data'
import type { GameData } from '../data/game-data.ts'
import { storeItem } from '../engine/draft.ts'
import type { Draft } from '../engine/draft.ts'
import type { GameEvent } from '../fight/events.ts'
import type { Rng } from '../rng.ts'
import { rollDrops } from '../rewards/drops.ts'
import { applyAutoSell } from '../storage/auto-sell.ts'
import type { PartyId } from '../state/types.ts'

/**
 * The loot of one kill (stage 4 Task 2): the monster's drops are rolled once for the kill, not once per member,
 * and everything goes into the account's shared storage. A plain item may then be sold at once by an auto-sell
 * rule (Task 8); a piece of equipment never is. Reports a `drop` event for each item and an `autoSold` event for
 * each sale to `events` (null: nobody is listening).
 */
export function lootKill(
  draft: Draft,
  data: GameData,
  rng: Rng,
  mob: Mob,
  partyId: PartyId,
  atMs: number,
  events: GameEvent[] | null
): void {
  for (const drop of rollDrops(mob, draft.state.settings, rng)) storeLoot(draft, data, mob.id, drop, partyId, atMs, events)
}

/** Puts one item a monster gave, by dropping it or by being robbed of it, into the shared storage, with its events. */
export function storeLoot(
  draft: Draft,
  data: GameData,
  mobId: number,
  loot: { itemId: number; amount: number },
  partyId: PartyId | null,
  atMs: number,
  events: GameEvent[] | null
): void {
  const pieces = storeItem(draft, data, loot.itemId, loot.amount)
  if (partyId !== null) events?.push({ kind: 'drop', atMs, partyId, mobId, itemId: loot.itemId, amount: loot.amount, pieceId: pieces[0] ?? null })
  if (pieces.length > 0) return
  const sold = applyAutoSell(draft, data, loot.itemId, atMs)
  if (sold !== null) events?.push(sold)
}
