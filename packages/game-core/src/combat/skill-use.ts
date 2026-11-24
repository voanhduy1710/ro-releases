import type { Element } from '@ro-idle/game-data'
import type { Rng } from '../rng.ts'

/**
 * One use of a skill, as the damage rules need it. The caller (a skill handler, through `skills/pipeline.ts`) works out the
 * skill's damage ratio, hit count and element for the level used and hands them in.
 */
export type SkillUse = {
  skillId: number
  level: number
  /** Damage in percent of the base roll: 100 is plain, 150 is one and a half times. */
  ratioPercent: number
  /**
   * Hit count as the skill database gives it for this level. A positive number multiplies the damage; a negative
   * one means a single hit shown as that many, so the damage is split and put back together.
   */
  hits: number
  /** Attacking element, already worked out (a skill that takes the weapon's element arrives with that element). */
  element: Element
  /**
   * Weapon skills only: damage added after the element table, after which the table is applied to the whole once
   * more. It is dealt even when the attack misses (Envenom's 15 per level, battle.cpp:3720-3724).
   */
  flatBonus?: number
  /**
   * The skill's own base damage, replacing the ordinary attack roll (Heal against Undead, battle.cpp:5891-5896;
   * shield skills supply their own weapon base).
   */
  fixedDamage?: number
  /** Magic only: the MATK roll is divided by this many targets before the ratio (Napalm Beat, battle.cpp:5975-5980). */
  splitAmong?: number
  /** Auto Counter uses BF_NORMAL for card conditions (counterattack.cpp:12). */
  normal?: boolean
  defenseBeforeRatio?:boolean
  hybridPhysical?:boolean
  /** Added after the MATK ratio and before gear/MDEF (Fire Pillar, battle.cpp:5999-6000). */
  magicFlatBonus?:number
  /** BF_WEAPON with a MATK base roll (Stave Crasher, battle.cpp:4150). */
  matkBase?:boolean
  /**
   * The skill's constant addition, rolled and added right after the skill ratio and before the skill's gear bonus
   * (`battle_calc_skill_constant_addition`, battle.cpp:4490-4507, applied at 5468). Shield Chain's shield bonus.
   */
  constantAddition?:(rng:Rng)=>number
  /**
   * Multiplies the whole ratio, the statuses' ratio bonus (Berserk, Overthrust) included (`base_skillratio *= 2`
   * after battle.cpp:4415-4433 added them). Joint Beat's broken neck.
   */
  ratioTimes?:number
}
