import type { Job, Stats, WeaponType } from '@ro-idle/game-data'
import { SKILL } from '../skills/ids.ts'
import type { Character } from '../state/types.ts'

/**
 * What learned passive skills add to derived stats. `computeDerived` folds every field in at the place the
 * reference does; the fields say where.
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
  /** Added to the reach of the normal attack, in cells (status.cpp:4489-4490). */
  attackRange: number
}

const NONE: PassiveAdjustments = Object.freeze({
  stats: Object.freeze({ str: 0, agi: 0, vit: 0, int: 0, dex: 0, luk: 0 }),
  hit: 0,
  flee: 0,
  aspdRate: 0,
  maxWeight: 0,
  attackRange: 0
})

/**
 * What the character's passive skills give, Pre-Renewal. `weaponType` is the one weapon type the reference works
 * with (`sd->status.weapon`).
 *
 * - Owl's Eye: DEX + 1 per level (status.cpp:4283-4284).
 * - Vulture's Eye: HIT + 1 per level, and with a bow reach + 1 cell per level (status.cpp:4485-4490).
 * - Improve Dodge: FLEE + 3 per level, + 4 for the second jobs of the Thief line (status.cpp:4517-4518).
 * - Enlarge Weight Limit: + 2000 (200 on the weight display) per level (status.cpp:3678-3679).
 *
 * The masteries and Double Attack change damage, not stats: they are in `combat/physical.ts`. Increase HP / SP
 * Recovery feed the rest rule (`rules/rest.ts`) and potions (`items/consumables.ts`).
 */
export function passiveAdjustments(character: Character, job: Job | undefined, weaponType: WeaponType): PassiveAdjustments {
  const skills = character.skills
  const owl = skills[SKILL.AC_OWL] ?? 0
  const vulture = skills[SKILL.AC_VULTURE] ?? 0
  const dodge = skills[SKILL.TF_MISS] ?? 0
  const carry = skills[SKILL.MC_INCCARRY] ?? 0
  const book=weaponType==='Book'?(skills[274] ?? 0):0
  // Reference status.cpp:3679-3681,4632-4633; plan makes learned Riding an automatic free Peco.
  const riding=(skills[63] ?? 0)>0
  if (owl === 0 && vulture === 0 && dodge === 0 && carry === 0 && !riding && book===0) return NONE

  const secondThief = job?.stage === 'second' && job.firstJob === 'Thief'
  return {
    stats: { str: 0, agi: 0, vit: 0, int: 0, dex: owl, luk: 0 },
    hit: vulture,
    flee: dodge * (secondThief ? 4 : 3),
    aspdRate: (riding?500-100*(skills[64] ?? 0):0)-5*book,
    maxWeight: 2000 * carry+(riding?10000:0),
    attackRange: weaponType === 'Bow' ? vulture : 0
  }
}
