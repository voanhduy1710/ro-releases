import type { Job } from '@ro-idle/game-data'
import type { GameData } from '../data/game-data.ts'
import type { WornPiece } from '../equipment/worn.ts'
import type { Character } from '../state/types.ts'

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
 * inventory including what is equipped (status.cpp:3668-3672). Cards inside a piece weigh nothing.
 */
export function weightCarried(character: Character, worn: readonly WornPiece[], data: GameData): number {
  let weight = 0
  for (const [itemId, amount] of Object.entries(character.carried)) {
    weight += (data.item(Number(itemId))?.weight ?? 0) * Math.max(amount, 0)
  }
  for (const w of worn) weight += w.item.weight
  return weight
}
