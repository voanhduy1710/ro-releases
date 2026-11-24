import type { Character } from '../state/types.ts'

/** conf/battle/player.conf:98 `max_hp_lv99`: the most HP a character below base level 100 can have. */
export const MAX_HP_CAP = 330000
/** conf/battle/player.conf:103 `max_sp`. */
export const MAX_SP_CAP = 1000000

export type PoolInput = {
  /** The job's base HP or SP at the character's base level; undefined for a job the data does not know. */
  base: number | undefined
  /** Total VIT (for HP) or INT (for SP). */
  stat: number
  transcendent: boolean
  /** The part of that stat that worn equipment and combos give (not cards): one extra point each. */
  statFromEquipment: number
  /** Flat bonus (`maxHp` / `maxSp`). */
  flat: number
  /** Percentage bonus from gear (`maxHpPercent` / `maxSpPercent`). */
  percent: number
  /** Status rate follows equipment rates, with its added amount truncated first (status.cpp:3546-3547). */
  statusPercent?:number
}

/**
 * Max HP or SP before the cap, as `status_calc_maxhp_pc` / `status_calc_maxsp_pc` work it out
 * (reference/src/map/status.cpp:3511-3604). The reference uses floating-point numbers here and cuts the fraction
 * off once at the end, so this does the same, in the same order:
 * base x (1 + stat/100), x 1.25 for transcendent jobs, + stat from equipment, + flat, then + percent of that.
 */
function pool(input: PoolInput): number {
  if (input.base === undefined) return 1
  let max = input.base
  if (input.stat > 0) max *= 1.0 + input.stat * 0.01
  if (input.transcendent) max *= 1.25
  max += input.statFromEquipment
  max += input.flat
  max += (max * input.percent) / 100
  max += Math.trunc(max*(input.statusPercent ?? 0)/100)
  return max < 1 ? 1 : Math.trunc(max)
}

export function maxHp(input: PoolInput): number {
  return Math.min(pool(input), MAX_HP_CAP) // status.cpp:4358-4359
}

export function maxSp(input: PoolInput): number {
  return Math.min(pool(input), MAX_SP_CAP) // status.cpp:4371
}

type Maximums = { maxHp: number; maxSp: number }

/** The character at full HP and SP: for a new character and for a base level up (`gainExp`'s `restoreHpSp`). */
export function withFullHpSp(character: Character, derived: Maximums): Character {
  return { ...character, hp: derived.maxHp, sp: derived.maxSp }
}

/**
 * The character with HP and SP brought back inside 0 to the maximum: after gear or stats change, the maximum may
 * have dropped below what the character holds. HP 0 stays 0 (dead).
 */
export function clampHpSp(character: Character, derived: Maximums): Character {
  const hp = Math.min(Math.max(character.hp, 0), derived.maxHp)
  const sp = Math.min(Math.max(character.sp, 0), derived.maxSp)
  return hp === character.hp && sp === character.sp ? character : { ...character, hp, sp }
}
