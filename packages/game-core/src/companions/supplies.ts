import { changeStack, putCharacter } from '../engine/draft.ts'
import type { Draft } from '../engine/draft.ts'
import type { Character } from '../state/types.ts'

/**
 * Food for a companion: from what the owner carries, then from the shared storage (stage 6 Task 4). In the
 * reference the food is looked for in the owner's inventory (`pc_search_inventory`, pet.cpp:1643, homunculus.cpp:883).
 */

/** How many of the item the owner carries plus what the shared storage holds. */
export function foodAvailable(draft: Draft, owner: Character, itemId: number): number {
  return (owner.carried[itemId] ?? 0) + (draft.state.account.storage.stacks[itemId] ?? 0)
}

/** Takes one of the item, carried first; null (and nothing taken) when there is none. Returns the owner as it now is. */
export function takeFood(draft: Draft, owner: Character, itemId: number): Character | null {
  const carried = owner.carried[itemId] ?? 0
  if (carried > 0) {
    const left = { ...owner.carried }
    if (carried > 1) left[itemId] = carried - 1
    else delete left[itemId]
    const changed = { ...owner, carried: left }
    putCharacter(draft, changed)
    return changed
  }
  if ((draft.state.account.storage.stacks[itemId] ?? 0) <= 0) return null
  changeStack(draft, itemId, -1)
  return owner
}
