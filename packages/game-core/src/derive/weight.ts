import type { Job } from '@ro-idle/game-data'
import type { GameData } from '../data/game-data.ts'
import type { WornPiece } from '../equipment/worn.ts'
import type { Character } from '../state/types.ts'

/** How loaded a character is: under half its limit, at 50% or more, or at 90% or more. */
export type WeightState = 'ok' | 'over50' | 'over90'

/**
 * The reference's two weight limits (`pc_is50overweight`, `pc_is90overweight`, reference/src/map/pc.hpp): at 50%
 * or more of the limit nothing regenerates, at 90% or more the character cannot attack or use skills.
 */
export function weightState(derived: { weightCarried: number; weightLimit: number }): WeightState {
  if (derived.weightCarried * 10 >= derived.weightLimit * 9) return 'over90'
  if (derived.weightCarried * 2 >= derived.weightLimit) return 'over50'
  return 'ok'
}

/**
 * How much the character can carry, in the tenths `Item.weight` uses (`status_calc_weight`,
 * reference/src/map/status.cpp:3663, 3677): the job's base + 300 per point of STR + flat bonuses.
 * STR here is the stat as raised with points (`sd->status.str`), without job or gear bonuses.
 */
export function weightLimit(job: Job | undefined, baseStr: number, flatBonus: number): number {
  return (job?.baseWeight ?? 0) + baseStr * 300 + flatBonus
}

/**
 * What the character carries: the consumables taken along and every worn piece, as the reference counts the whole
 * inventory including what is equipped (status.cpp:3668-3672). Cards inside a piece weigh nothing, and neither
 * does ammunition: an unlocked arrow type is unlimited and weightless (design 6.6).
 */
export function weightCarried(character: Character, worn: readonly WornPiece[], data: GameData): number {
  let weight = 0
  for (const [itemId, amount] of Object.entries(character.carried)) {
    weight += (data.item(Number(itemId))?.weight ?? 0) * Math.max(amount, 0)
  }
  for (const w of worn) if (w.source !== 'ammo') weight += w.item.weight
  return weight
}
