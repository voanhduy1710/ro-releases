import type { GameData } from '../data/game-data.ts'
import { changeStack, isEquipment, storeItem } from '../engine/draft.ts'
import type { Draft } from '../engine/draft.ts'
import { tuning } from '../tuning.ts'

/**
 * Up to 0.3.0 a thief's stolen weapons and armour lay in its own bag, and a rebirth or a deletion put them into the
 * storage as a stack, like potions. Gear in a stack can be sold but not worn, refined or carded. When a save is loaded
 * each one becomes a piece of its own, unrefined and without cards, which is all a stack can say of it. Idempotent.
 */
export function unstackGear(draft: Draft, data: GameData): string[] {
  let made = 0
  for (const [key, amount] of Object.entries(draft.state.account.storage.stacks)) {
    const itemId = Number(key)
    // An amount no thief can have reached is left alone, as in `freeThiefBags`: every one becomes a record.
    if (!isEquipment(data, itemId) || !Number.isSafeInteger(amount) || amount <= 0 || amount > tuning.maxItemAmount) continue
    changeStack(draft, itemId, -amount)
    storeItem(draft, data, itemId, amount)
    made += amount
  }
  return made === 0 ? [] : [`Made ${made} pieces of gear out of stacks in the storage`]
}
