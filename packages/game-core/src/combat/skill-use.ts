import type { Element } from '@ro-idle/game-data'

/**
 * One use of a skill, as the damage rules need it. The caller (the skill handlers of stage 3) works out the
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
}
