import type { Element, Race, Size, Stat } from './common.ts'
import type { Effect } from './effect.ts'
import type { WeaponType } from './item.ts'

/**
 * Elemental damage modifiers in percent: `levels[defenderElementLevel - 1][attackElement][defenderElement]`.
 * 100 is normal damage, 0 none, negative values heal the defender.
 */
export type ElementTable = {
  levels: Record<Element, Record<Element, number>>[]
}

/** Weapon damage in percent against each monster size, per weapon type. */
export type SizeTable = Record<WeaponType, Record<Size, number>>

export type Pet = {
  /** The monster this pet is. */
  mobId: number
  /** Item that catches it; null when it cannot be caught with an item. */
  tameItemId: number | null
  eggItemId: number
  /** Accessory the pet can wear; null for none. */
  equipItemId: number | null
  foodItemId: number | null
  /** Hunger lost every `hungryDelaySeconds`. */
  fullness: number
  hungryDelaySeconds: number
  /** Hunger restored per feeding. */
  hungerIncrease: number
  intimacyStart: number
  intimacyFed: number
  intimacyOverfed: number
  intimacyHungry: number
  intimacyOwnerDie: number
  /** Chance out of 10,000 that taming succeeds. */
  captureRate: number
  /** Raw rAthena script, kept for reference only. */
  script: string | null
  /** Bonuses the owner gets while the pet is out. Conditions on intimacy use the `petIntimacy` formula. */
  effects: Effect[]
  fullyTranslated: boolean
}

export type HomunculusStatGrowth = {
  base: number
  /** Each level adds a random amount in this range, in tenths (HP and SP: whole points). */
  growthMin: number
  growthMax: number
  /** Evolving adds a random amount in this range, once. */
  evolutionMin: number
  evolutionMax: number
}

export type HomunculusSkill = {
  skillId: number
  maxLevel: number
  minLevel: number
  minIntimacy: number
  needsEvolution: boolean
  requires: { skillId: number; level: number }[]
}

export type Homunculus = {
  /** Internal class name, for example `Lif` or `Lif2` (the second look of the same kind). */
  class: string
  name: string
  /** Class it evolves into. */
  evolutionClass: string
  foodItemId: number
  /** Milliseconds between hunger ticks. */
  hungryDelay: number
  race: Race
  element: Element
  size: Size
  evolutionSize: Size
  /** Base attack delay in the same 2 ms units as `Job.baseAttackDelay`. */
  attackDelay: number
  stats: Record<'hp' | 'sp' | Stat, HomunculusStatGrowth>
  skills: HomunculusSkill[]
}

/** Experience a homunculus needs per level; `exp[n - 1]` takes it from level n to n + 1. */
export type HomunculusExpTable = {
  exp: number[]
}

export type HomunculusData = {
  kinds: Homunculus[]
  expTable: HomunculusExpTable
}

export type Mercenary = {
  id: number
  aegisName: string
  name: string
  level: number
  hp: number
  sp: number
  attackMin: number
  attackMax: number
  defense: number
  magicDefense: number
  stats: Record<Stat, number>
  attackRange: number
  skillRange: number
  chaseRange: number
  size: Size
  race: Race
  element: Element
  elementLevel: number
  /** Milliseconds to walk one cell. */
  walkSpeed: number
  /** Milliseconds between two normal attacks. */
  attackDelay: number
  attackMotion: number
  damageMotion: number
  skills: { skillId: number; maxLevel: number }[]
}

/**
 * Arrow crafting (`arrow-crafting.json`, from `db/create_arrow_db.yml`): what one source item turns into when a
 * character with Arrow Crafting uses it. The game uses it only to unlock an arrow type (design 6.6).
 */
export type ArrowRecipe = {
  sourceItemId: number
  makes: { arrowItemId: number; amount: number }[]
}
