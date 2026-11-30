import type { Stats } from '@ro-idle/game-data'

/**
 * Companions of stage 6 (Tasks 4, 4b, 5, 6): pets (account-wide, one lent to a character at a time), the
 * homunculus of an Alchemist or Creator, and a hired mercenary. The fields are those of the plan's "Produces"
 * blocks (docs/superpowers/plans/2026-11-20-stage-6-systems.md), plus the points in game time at which the next
 * hunger tick or contract retry falls (`nextHungerAtMs`, `retryAtMs`) and whether the upkeep is stopped
 * (`upkeepStopped`): upkeep is worked out as arithmetic over elapsed time, and keeping those as whole numbers in
 * the state is what makes 8 hours in one step the same as 8 hours in 1-second steps.
 */

/** Why a companion's upkeep stopped (one `upkeepStopped` event when it stops; none again until it has resumed). */
export type UpkeepStopReason =
  /** A feeding was due and neither the owner nor the shared storage had the food. */
  | 'noFood'
  /** A renewal was due and the purse could not pay the fee. */
  | 'noZeny'
  /** A renewal was due and the owner's base level is below what the grade needs (only a hand-edited save). */
  | 'baseLevelTooLow'
  /** A renewal was due and the owner's loyalty with the guild is below what the grade needs (grades 7 to 10). */
  | 'loyaltyTooLow'

export type Pet = {
  /** 'pet1', 'pet2' … unique in `Account.pets`. */
  id: string
  /** The monster it is (`pets.json` row). */
  mobId: number
  name: string
  /** 1 to 1,000 (`PET_INTIMATE_MAX`, pet.hpp:82). Loyal from 910 (`PET_INTIMATE_LOYAL`, pet.hpp:81). Never 0 here. */
  intimacy: number
  /** 0 to 100 (`PET_HUNGRY_STUFFED`, pet.hpp:91). */
  hunger: number
  /** Wears its accessory (`pets.json` `equipItemId`); put on once with `equipPetAccessory`. */
  accessory: boolean
  /** Game time of its next hunger tick while a character has it out; null while it rests in its egg. */
  nextHungerAtMs: number | null
  upkeepStopped: UpkeepStopReason | null
}

/** One taming item reserved from the storage, to be used on `mobId` by `characterId`'s party. */
export type TameOrder = { mobId: number; characterId: string }

export type Homunculus = {
  /** Class name in `homunculus.json` (`Lif`, `Lif2` …); it stays the same after evolution (`evolved`). */
  kind: string
  name: string
  level: number
  exp: number
  hp: number
  sp: number
  maxHp: number
  maxSp: number
  /**
   * Stats in tenths, as the reference keeps them (`homun.str = base.str * 10`, homunculus.cpp:1268-1273): 170 is
   * STR 17. Level ups add whole points only (homunculus.cpp:535-541), so they stay multiples of 10.
   */
  stats: Stats
  /** Intimacy times 100, as the reference (2100 = 21.00 at creation, homunculus.cpp:1259; 100,000 at most). */
  intimacy: number
  /** 0 to 100. */
  hunger: number
  skills: Record<number, number>
  /** Earned tree entries with intimacy/evolution gates; absent in old saves means derive from current eligibility. */
  unlockedSkills?: number[]
  skillPoints: number
  evolved: boolean
  alive: boolean
  /** Game time of its next hunger tick (while it is alive). */
  nextHungerAtMs: number
  upkeepStopped: UpkeepStopReason | null
}

export const MERCENARY_TYPES = ['Archer', 'Lancer', 'Swordman'] as const
export type MercenaryType = (typeof MERCENARY_TYPES)[number]

export type Mercenary = {
  /** Row of `mercenaries.json`. */
  mercId: number
  hp: number
  sp: number
  /** Game time at which the 30-minute contract ends. */
  contractEndsAtMs: number
  kills: number
}

/** What the character wants hired; kept when a renewal fails, so it is tried again. */
export type MercenaryOrder = {
  type: MercenaryType
  /** 1 to 10. */
  grade: number
  /** Hire the same mercenary again the moment the contract ends, wherever the party is. */
  autoRenew: boolean
  /** Game time of the next try after a renewal failed; null while none is waiting. */
  retryAtMs: number | null
  upkeepStopped: UpkeepStopReason | null
}

/** Loyalty with each mercenary guild (`arch_faith`, `spear_faith`, `sword_faith`; 0 to 32,767, mercenary.cpp:169). */
export type MercenaryLoyalty = Record<MercenaryType, number>
