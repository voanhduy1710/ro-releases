import type { Effect } from './effect.ts'

export const ITEM_TYPES = [
  'Healing',
  'Usable',
  /** Usable item that is only consumed once its effect goes through (scrolls, taming items). */
  'DelayConsume',
  /** Usable item from the cash shop. */
  'Cash',
  'Etc',
  'Weapon',
  'Armor',
  'Card',
  'Ammo',
  'PetEgg',
  'PetArmor'
] as const
export type ItemType = (typeof ITEM_TYPES)[number]

/** `Fist` is "no weapon"; no item has it, but job attack-speed tables do. */
export const WEAPON_TYPES = [
  'Fist',
  'Dagger',
  '1hSword',
  '2hSword',
  '1hSpear',
  '2hSpear',
  '1hAxe',
  '2hAxe',
  'Mace',
  '2hMace',
  'Staff',
  '2hStaff',
  'Bow',
  'Knuckle',
  'Musical',
  'Whip',
  'Book',
  'Katar',
  'Revolver',
  'Rifle',
  'Gatling',
  'Shotgun',
  'Grenade',
  'Huuma'
] as const
export type WeaponType = (typeof WEAPON_TYPES)[number]

export const AMMO_TYPES = [
  'Arrow',
  'Dagger',
  'Bullet',
  'Shell',
  'Grenade',
  'Shuriken',
  'Kunai',
  'Cannonball',
  'Throwweapon'
] as const
export type AmmoType = (typeof AMMO_TYPES)[number]

/**
 * Where equipment is worn. An item with several slots fills all of them (a two-handed weapon has both hands),
 * except `accessory`, which means either accessory slot. For a card it is the kind of equipment it can go into.
 */
export const EQUIP_SLOTS = [
  'headTop',
  'headMid',
  'headLow',
  'armor',
  /** Weapon hand. */
  'rightHand',
  /** Shield hand; an Assassin's second weapon also goes here. */
  'leftHand',
  'garment',
  'shoes',
  'accessory',
  'ammo',
  'costumeHeadTop',
  'costumeHeadMid',
  'costumeHeadLow',
  'costumeGarment'
] as const
export type EquipSlot = (typeof EQUIP_SLOTS)[number]

/**
 * Job groups that equipment is restricted by. These are rAthena's equip groups, not jobs: `Knight` covers Knight and
 * Lord Knight, `BardDancer` both Bard and Dancer lines.
 */
export const EQUIP_JOBS = [
  'Novice',
  'Swordman',
  'Mage',
  'Archer',
  'Acolyte',
  'Merchant',
  'Thief',
  'Knight',
  'Priest',
  'Wizard',
  'Blacksmith',
  'Hunter',
  'Assassin',
  'Crusader',
  'Monk',
  'Sage',
  'Rogue',
  'Alchemist',
  'BardDancer',
  'Taekwon',
  'StarGladiator',
  'SoulLinker',
  'Gunslinger',
  'Ninja',
  'SuperNovice'
] as const
export type EquipJob = (typeof EQUIP_JOBS)[number]

/** `transcendent` are the reborn jobs (High Novice to Lord Knight and the like). */
export type JobTier = 'normal' | 'transcendent' | 'baby'

export type ItemTradeRules = {
  canDrop: boolean
  canTrade: boolean
  canSell: boolean
  canStore: boolean
  canCart: boolean
}

export type Item = {
  id: number
  /** Internal name, unique. */
  aegisName: string
  name: string
  type: ItemType
  weaponType: WeaponType | null
  ammoType: AmmoType | null
  /** Price in NPC shops, in zeny. */
  buy: number
  /** What an NPC pays for it, in zeny. */
  sell: number
  /** In tenths of a weight unit: 10 here is 1 weight in the game. */
  weight: number
  attack: number
  magicAttack: number
  defense: number
  /** Attack range in cells (weapons). */
  range: number
  /** Card slots. */
  slots: number
  /** Job groups that can wear it; null means every job. */
  jobs: EquipJob[] | null
  /** Job tiers that can wear it; null means every tier. */
  tiers: JobTier[] | null
  gender: 'Female' | 'Male' | 'Both'
  slotsWorn: EquipSlot[]
  /** 1 to 4 for weapons, otherwise 0. Sets refine bonus and success rates. */
  weaponLevel: number
  /** Minimum base level to wear it; 0 for none. */
  equipLevelMin: number
  /** Maximum base level to wear it; 0 for none. */
  equipLevelMax: number
  refineable: boolean
  /** Sprite number shown on the character (headgear, weapon look). */
  view: number
  /** Seconds before another item sharing the same delay can be used; 0 for none. */
  useDelaySeconds: number
  trade: ItemTradeRules
  /** Raw rAthena scripts, kept for reference only. Game rules read the `effects` lists. */
  script: string | null
  equipScript: string | null
  unequipScript: string | null
  /** While worn (equipment, cards) or when used (consumables). */
  effects: Effect[]
  /** Once, at the moment it is put on. */
  equipEffects: Effect[]
  /** Once, at the moment it is taken off. */
  unequipEffects: Effect[]
  /** False when at least one statement of its scripts is missing from the effect lists (see import-report.json). */
  fullyTranslated: boolean
  /**
   * True when a translated effect is in the lists but nothing runs it yet: a `timedBonus` (autobonus) needs the
   * status engine. `collectBonuses` skips such effects, so the item shows "effect not active in this version".
   * Independent of `fullyTranslated`.
   */
  hasInactiveEffects: boolean
}

/** A set bonus: wearing every item of any one of `sets` gives `effects`. */
export type ItemCombo = {
  /** Each entry is one complete set of item ids. */
  sets: number[][]
  script: string
  effects: Effect[]
  fullyTranslated: boolean
  /** True when `effects` holds a timed bonus (autobonus) that the game does not apply yet; same meaning as on `Item`. */
  hasInactiveEffects: boolean
}

export type RefineCost = {
  /** Which ore route: `Normal`, `Enriched`, `HD` and so on. */
  type: string
  /** Success chance out of 10,000. */
  rate: number
  /** Zeny fee. */
  price: number
  materialItemId: number
  /** On failure, chance out of 10,000 that the item is destroyed. */
  breakRate: number
  /** On failure without breaking, refine levels lost. */
  downgrade: number
}

export type RefineStep = {
  /** The refine level reached by this step (1 to 20). */
  level: number
  /**
   * Total bonus at this refine level, in hundredths: for weapons 200 is +2 attack, for armour 70 is +0.7 defence
   * (the server rounds the sum).
   */
  bonus: number
  /** Weapons past the safe limit: each hit adds a random 0 to this much attack (same hundredths scale). */
  randomBonus: number
  costs: RefineCost[]
}

/** Refine table for armour (`group: 'Armor'`, level 1) or one weapon level (`group: 'Weapon'`, levels 1 to 4). */
export type RefineTable = {
  group: string
  level: number
  steps: RefineStep[]
}
