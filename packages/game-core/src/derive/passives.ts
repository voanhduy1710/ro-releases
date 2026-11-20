import type { Stats } from '@ro-idle/game-data'

/**
 * What learned passive skills add to derived stats. `computeDerived` already folds every field in at the place
 * the reference does; the fields say where.
 */
export type PassiveAdjustments = {
  /** Added to the stats with the job bonuses, before anything is worked out from them (status.cpp:4278-4288). */
  stats: Stats
  /** Added after the gear's percentage is applied (status.cpp:4480-4509). */
  hit: number
  /** Added after the gear's percentage is applied (status.cpp:4516-4524). */
  flee: number
  /** Added to the attack speed rate, out of 1000; positive is slower (status.cpp:4625-4635). */
  aspdRate: number
  /** Added to the weight limit, in `Item.weight` units (status.cpp:3678-3687). */
  maxWeight: number
}

const NONE: PassiveAdjustments = Object.freeze({
  stats: Object.freeze({ str: 0, agi: 0, vit: 0, int: 0, dex: 0, luk: 0 }),
  hit: 0,
  flee: 0,
  aspdRate: 0,
  maxWeight: 0
})

/**
 * EXTENSION POINT for stage 3, which brings skills: take the character (and the weapon type held) and return what
 * its passive skills give: Owl's Eye DEX, Increase Dodge flee, Vulture's Eye hit, the Peco riding speed penalty,
 * Enlarge Weight Limit. Add a field to `PassiveAdjustments` for a passive that touches something else. Until then
 * no skill changes a derived stat.
 */
export function passiveAdjustments(): PassiveAdjustments {
  return NONE
}
