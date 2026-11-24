import type { Element } from './common.ts'
import type { AmmoType, WeaponType } from './item.ts'

/** `Weapon` skills deal physical damage, `Magic` magical, `Misc` neither (traps, falcon); `None` deal no damage. */
export type SkillType = 'None' | 'Weapon' | 'Magic' | 'Misc'

export type SkillTargetType =
  /** Never cast; always on. */
  | 'Passive'
  /** Aimed at an enemy. */
  | 'Attack'
  /** Aimed at a cell. */
  | 'Ground'
  | 'Self'
  /** Aimed at an ally (or anyone). */
  | 'Support'
  | 'Trap'

/**
 * `Weapon`: the element of the user's weapon. `Endowed`: the element the user's weapon is enchanted with.
 * `Random`: a random element per cast.
 */
export type SkillElement = Element | 'Weapon' | 'Endowed' | 'Random'

export type SkillItemCost = {
  itemId: number
  amount: number
  /** Skill level this cost belongs to; null when every level needs it. */
  level: number | null
}

export type SkillRequirements = {
  hpCost: number[]
  spCost: number[]
  /** Percent of HP: positive of current HP, negative of maximum HP. */
  hpRateCost: number[]
  /** Percent of SP: positive of current SP, negative of maximum SP. */
  spRateCost: number[]
  /** Only usable while HP is at or below this percentage; 0 for no limit. */
  maxHpTrigger: number[]
  zenyCost: number[]
  spiritSphereCost: number[]
  /** Weapon types it can be used with; null for any. */
  weapons: WeaponType[] | null
  /** Ammunition types it needs; null for none. */
  ammo: AmmoType[] | null
  ammoAmount: number[]
  /** Special state needed, as named in the reference: `Shield`, `Cart`, `Riding`, `Falcon` and so on. */
  state: string | null
  /** Statuses the user must be under. */
  statuses: string[]
  items: SkillItemCost[]
  /** One of these items must be worn. */
  equipment: number[]
}

/** The lasting thing a ground skill places (Storm Gust's storm, a trap, Safety Wall). */
export type SkillUnit = {
  /** rAthena's unit type name. */
  id: string
  /** Shape of the placed cells: n means a (2n+1) x (2n+1) square; -1 means a skill-specific shape. */
  layout: number[]
  /** How far each placed cell reaches, in cells. */
  range: number[]
  /** Milliseconds between two hits on the same target. */
  intervalMs: number
  /** Who it affects: `Enemy`, `Friend`, `All` and so on. */
  target: string
  flags: string[]
}

/**
 * One skill. Level arrays store thirteen server levels, independently of the learnable maxLevel; index 0
 * is level 1. The JSON field names and array values within the old range remain compatible. Numeric arrays
 * use reference parseNode pattern filling; Element lists leave unlisted levels Neutral. Core skillLevel
 * reproduces skill_get_lv beyond thirteen; paid requirements cap at thirteen. Times are milliseconds.
 */
export type Skill = {
  id: number
  /** Internal name, for example `SM_BASH`. */
  aegisName: string
  name: string
  maxLevel: number
  type: SkillType
  targetType: SkillTargetType
  /** How damage is worked out, as named in the reference: `Splash`, `IgnoreDefense`, `IgnoreFlee`, `Critical`… */
  damageFlags: string[]
  /** Other properties as named in the reference: `IsQuest`, `IsNpc`, `IsSong`, `TargetSelf`… */
  flags: string[]
  /**
   * Cast range in cells. A negative value means "the user's attack range", plus the absolute value minus 1
   * (so -1 is plain attack range).
   */
  range: number[]
  /** `Multi_Hit`: `hitCount` hits shown and counted separately. `Single`: one hit, damage multiplied where relevant. */
  hit: 'Normal' | 'Single' | 'Multi_Hit'
  /** Number of hits; a negative value means the damage is split over that many shown hits. */
  hitCount: number[]
  element: SkillElement[]
  /** Radius of the area hit around the target: n means (2n+1) x (2n+1) cells; -1 means the whole screen. */
  splashArea: number[]
  /** Cells the target is pushed back. */
  knockback: number[]
  /** Most copies of the skill's ground effect one caster may have at once; 0 for no limit. */
  activeInstances: number[]
  /** True when being hit interrupts the cast. */
  castInterruptible: boolean
  /** Percent of defence lost while casting. */
  castDefenseReduction: number
  castTime: number[]
  /** Reference CastTimeFlags; absent in older generated bundles. */
  castTimeFlags?:string[]
  /** After the skill, time before any other skill can be used. */
  afterCastDelay: number[]
  /** Reference CastDelayFlags (`delaynodex`); absent in older generated bundles. */
  castDelayFlags?:string[]
  /** After the skill, time before the character can move. */
  afterCastWalkDelay: number[]
  /** Main duration; what it times depends on the skill (the buff, the ground effect). */
  duration1: number[]
  /** Second duration; usually how long the status it inflicts lasts. */
  duration2: number[]
  /** Time before this same skill can be used again. */
  cooldown: number[]
  requires: SkillRequirements
  unit: SkillUnit | null
  /** The status this skill gives or inflicts, as spelled in rAthena's status database; null for none. */
  status: string | null
}
