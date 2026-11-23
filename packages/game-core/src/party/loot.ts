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
  for (const drop of rollDrops(mob, draft.state.settings, rng)) {
    const pieces = storeItem(draft, data, drop.itemId, drop.amount)
    events?.push({ kind: 'drop', atMs, partyId, mobId: mob.id, itemId: drop.itemId, amount: drop.amount, pieceId: pieces[0] ?? null })
    if (pieces.length === 0) {
      const sold = applyAutoSell(draft, data, drop.itemId, atMs)
      if (sold !== null) events?.push(sold)
    }
  }
}
