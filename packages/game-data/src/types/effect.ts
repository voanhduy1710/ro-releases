import type { Element, MonsterClass, Race, Size, Stat } from './common.ts'
import type { EquipSlot, WeaponType } from './item.ts'

/**
 * What items, cards and combos do, as data. The importer translates rAthena's item scripts into these records so
 * the game rules never read script text.
 *
 * Scales used throughout: `chance` is out of 10,000 (100 = 1%), `percent` is a plain percentage (30 = 30%),
 * times are milliseconds unless the field name says otherwise.
 */

/** A number, or a small formula worked out for the character that carries the effect. */
export type Amount = number | Formula

export type Formula =
  /**
   * Refine level (0 to 10) of the item carrying the effect; for a card, of the equipment it sits in. With `slot`,
   * the refine level of whatever is worn in that slot instead.
   */
  | { kind: 'refine'; slot?: EquipSlot }
  | { kind: 'baseLevel' }
  | { kind: 'jobLevel' }
  /** A stat as raised with stat points, without bonuses from gear or buffs. */
  | { kind: 'baseStat'; stat: Stat }
  /** Learned level of a skill; 0 when not learned. */
  | { kind: 'skillLevel'; skillId: number }
  /** Intimacy (0 to 1,000) of the pet that is out; only used by pet bonuses. 910 and up is "loyal". */
  | { kind: 'petIntimacy' }
  /** A whole number picked uniformly from min to max, both included, every time the effect is applied. */
  | { kind: 'random'; min: Amount; max: Amount }
  /** `div` drops the remainder (7 div 2 = 3), as integer division does in the scripts. */
  | { kind: 'calc'; op: 'add' | 'sub' | 'mul' | 'div' | 'mod' | 'min' | 'max' | 'pow'; left: Amount; right: Amount }
  | { kind: 'choose'; when: Condition; then: Amount; otherwise: Amount }

export type Comparison = 'eq' | 'ne' | 'lt' | 'le' | 'gt' | 'ge'

export type Condition =
  | { kind: 'compare'; left: Amount; op: Comparison; right: Amount }
  /**
   * The character's job is one of `jobs` (names as in `jobs.json`).
   * `exact`: that very job. `base`: ignoring transcendent and baby forms (a Lord Knight counts as Knight).
   * `first`: by first-job line (a Lord Knight counts as Swordman).
   */
  | { kind: 'job'; match: 'exact' | 'base' | 'first'; jobs: string[] }
  /** The weapon in the right hand is one of these types. */
  | { kind: 'weaponType'; types: WeaponType[] }
  /** Every one of these items is worn (cards count through the equipment they sit in). */
  | { kind: 'wearing'; itemIds: number[] }
  | { kind: 'all'; of: Condition[] }
  | { kind: 'any'; of: Condition[] }
  | { kind: 'not'; of: Condition }

/** `Player` is a human player character; monsters shaped like humans are `Demihuman`. */
export type RaceTarget = Race | 'Player' | 'Doram' | 'All'
export type ElementTarget = Element | 'All'
export type SizeTarget = Size | 'All'
export type ClassTarget = MonsterClass | 'All'

/** Which of the character's attacks set an effect off. */
export type AttackTrigger = {
  melee: boolean
  ranged: boolean
  /** Physical attacks and weapon skills. */
  weapon: boolean
  magic: boolean
  /** Misc damage: traps, falcon and the like. */
  misc: boolean
  normalAttacks: boolean
  skills: boolean
}

/** Which attacks may inflict a status, and on whom. */
export type StatusTrigger = {
  on: 'self' | 'target'
  melee: boolean
  ranged: boolean
  weapon: boolean
  magic: boolean
  misc: boolean
}

/** How an automatically cast skill is aimed and levelled. */
export type AutoCastOptions = {
  /** `auto`: on the enemy, unless the skill is a self or support skill. */
  castOn: 'auto' | 'self' | 'enemy'
  /** Cast at a random level from 1 up to `level`. */
  randomLevel: boolean
}

/** The value type behind each field kind used in `BONUS_SHAPES`. */
type FieldTypes = {
  amount: Amount
  stat: Stat
  race: RaceTarget
  element: ElementTarget
  size: SizeTarget
  class: ClassTarget
  /** A monster group from `Mob.raceGroups`, for example `Goblin`. */
  raceGroup: string
  /** Status name as spelled in rAthena's status database, for example `Stun`. */
  status: string
  skillId: number
  itemId: number
  mobId: number
  /** Name of an item group, for example `Potion`. */
  itemGroup: string
  resource: 'hp' | 'sp'
  gear: 'weapon' | 'armor' | 'helm' | 'shield' | 'garment' | 'shoes'
  attackTrigger: AttackTrigger
  statusTrigger: StatusTrigger
  autoCast: AutoCastOptions
}

type FieldKind = keyof FieldTypes | `${keyof FieldTypes}?`

/**
 * Every passive bonus an item can give and the fields it carries. A field kind ending in `?` is optional.
 * `percent` fields add to the named quantity (negative values reduce it); `chance` fields are out of 10,000.
 */
export const BONUS_SHAPES = {
  // Stats
  stat: { stat: 'stat', value: 'amount' },
  allStats: { value: 'amount' },
  maxHp: { value: 'amount' },
  maxHpPercent: { percent: 'amount' },
  maxSp: { value: 'amount' },
  maxSpPercent: { percent: 'amount' },
  /** Flat attack added before modifiers (rAthena's bBaseAtk). */
  baseAtk: { value: 'amount' },
  /** Flat attack counted like weapon attack (rAthena's bAtk). */
  atk: { value: 'amount' },
  matk: { value: 'amount' },
  matkPercent: { percent: 'amount' },
  /** Equipment (hard) defence. */
  def: { value: 'amount' },
  defPercent: { percent: 'amount' },
  /** VIT-based (soft) defence. */
  softDef: { value: 'amount' },
  softDefPercent: { percent: 'amount' },
  mdef: { value: 'amount' },
  mdefPercent: { percent: 'amount' },
  softMdef: { value: 'amount' },
  softMdefPercent: { percent: 'amount' },
  hit: { value: 'amount' },
  hitPercent: { percent: 'amount' },
  flee: { value: 'amount' },
  fleePercent: { percent: 'amount' },
  perfectDodge: { value: 'amount' },
  crit: { value: 'amount' },
  /** Critical bonus that only applies to ranged normal attacks. */
  critRanged: { value: 'amount' },
  critVsRace: { race: 'race', value: 'amount' },
  critDamagePercent: { percent: 'amount' },
  /** Chance in percent that an attack cannot miss; only the highest such bonus counts. */
  perfectHitPercent: { percent: 'amount' },
  /** Like `perfectHitPercent`, but stacks with it and with itself. */
  perfectHitAddPercent: { percent: 'amount' },
  /** Chance in percent of a double attack with any weapon; only the highest such bonus counts. */
  doubleAttackPercent: { percent: 'amount' },
  /** Flat ASPD points. */
  aspd: { value: 'amount' },
  aspdPercent: { percent: 'amount' },
  /** Only the highest such bonus counts. */
  moveSpeedPercent: { percent: 'amount' },
  /** Adds to movement speed and stacks. */
  moveSpeedAddPercent: { percent: 'amount' },
  attackRange: { value: 'amount' },
  /** In the same units as `Item.weight`. */
  maxWeight: { value: 'amount' },

  // Recovery
  hpRegenPercent: { percent: 'amount' },
  spRegenPercent: { percent: 'amount' },
  /** Gains `value` of the resource every `intervalMs`. */
  gainOverTime: { resource: 'resource', value: 'amount', intervalMs: 'amount' },
  /** Loses `value` of the resource every `intervalMs`. */
  lossOverTime: { resource: 'resource', value: 'amount', intervalMs: 'amount' },
  noRegen: { resource: 'resource' },
  spCostPercent: { percent: 'amount' },
  /** SP cost of one skill goes down by `value` points. */
  skillSpCostReduction: { skillId: 'skillId', value: 'amount' },
  healPowerPercent: { percent: 'amount' },
  /** Healing received from skills. */
  healReceivedPercent: { percent: 'amount' },
  skillHealPercent: { skillId: 'skillId', percent: 'amount' },
  skillHealReceivedPercent: { skillId: 'skillId', percent: 'amount' },
  /** HP restored by healing items; without `itemId` / `itemGroup` it applies to all of them. */
  itemHealPercent: { itemId: 'itemId?', itemGroup: 'itemGroup?', percent: 'amount' },
  fullRecoveryOnRevive: {},

  // Casting
  castTimePercent: { skillId: 'skillId?', percent: 'amount' },
  skillDelayPercent: { percent: 'amount' },
  uninterruptibleCast: {},
  noGemstones: {},

  // Damage dealt
  skillDamagePercent: { skillId: 'skillId', percent: 'amount' },
  meleeDamagePercent: { percent: 'amount' },
  rangedDamagePercent: { percent: 'amount' },
  physicalDamageVsRace: { race: 'race', percent: 'amount' },
  physicalDamageVsElement: { element: 'element', percent: 'amount', trigger: 'attackTrigger?' },
  physicalDamageVsSize: { size: 'size', percent: 'amount' },
  physicalDamageVsClass: { class: 'class', percent: 'amount' },
  physicalDamageVsMonster: { mobId: 'mobId', percent: 'amount' },
  magicDamageVsRace: { race: 'race', percent: 'amount' },
  magicDamageVsElement: { element: 'element', percent: 'amount' },
  magicDamageVsSize: { size: 'size', percent: 'amount' },
  magicDamageVsClass: { class: 'class', percent: 'amount' },
  /** Damage of magic of the given element. */
  magicElementDamagePercent: { element: 'element', percent: 'amount' },
  damageVsRaceGroup: { raceGroup: 'raceGroup', percent: 'amount' },
  /** Normal attacks take this element. */
  attackElement: { element: 'element' },
  ignoreSizePenalty: {},
  /** Ignores the target's defence entirely. */
  ignoreDefVsRace: { race: 'race' },
  ignoreDefVsElement: { element: 'element' },
  ignoreDefVsClass: { class: 'class' },
  ignoreMdefVsRace: { race: 'race' },
  ignoreDefPercentVsRace: { race: 'race', percent: 'amount' },
  ignoreDefPercentVsClass: { class: 'class', percent: 'amount' },
  ignoreMdefPercentVsRace: { race: 'race', percent: 'amount' },
  ignoreMdefPercentVsClass: { class: 'class', percent: 'amount' },
  /** Damage grows with the target's defence instead of shrinking (Ice Pick). */
  defRatioDamageVsRace: { race: 'race' },
  defRatioDamageVsClass: { class: 'class' },
  /** Normal attacks also hit everything within `radius` cells; only the highest such bonus counts. */
  splashRadius: { radius: 'amount' },
  skillKnockback: { skillId: 'skillId', cells: 'amount' },

  // Damage taken
  damageReductionFromRace: { race: 'race', percent: 'amount', trigger: 'attackTrigger?' },
  damageReductionFromElement: { element: 'element', percent: 'amount', trigger: 'attackTrigger?' },
  damageReductionFromSize: { size: 'size', percent: 'amount' },
  damageReductionFromClass: { class: 'class', percent: 'amount' },
  damageReductionFromMonster: { mobId: 'mobId', percent: 'amount' },
  damageReductionFromRaceGroup: { raceGroup: 'raceGroup', percent: 'amount' },
  damageReductionFromSkill: { skillId: 'skillId', percent: 'amount' },
  meleeDamageReduction: { percent: 'amount' },
  rangedDamageReduction: { percent: 'amount' },
  magicDamageReduction: { percent: 'amount' },
  miscDamageReduction: { percent: 'amount' },
  /** Percent chance that a physical hit does nothing. */
  physicalImmunityPercent: { percent: 'amount' },
  /** Percent chance that any magic, helpful or harmful, does nothing. */
  magicImmunityPercent: { percent: 'amount' },
  critDefense: { percent: 'amount' },
  /** Armour takes this element. */
  armorElement: { element: 'element' },
  meleeReflectPercent: { percent: 'amount' },
  rangedReflectPercent: { percent: 'amount' },
  /** Chance that a targeted spell bounces back to its caster. */
  magicReflectChance: { chance: 'amount' },
  noKnockback: {},
  /** Never flinches when hit (permanent Endure). */
  noFlinch: {},
  seeHidden: {},
  unbreakable: { gear: 'gear' },
  /** All worn gear breaks `percent` less often. */
  breakResistancePercent: { percent: 'amount' },

  // Status effects
  /** Chance to inflict the status when attacking. */
  statusOnAttack: { status: 'status', chance: 'amount', trigger: 'statusTrigger?', durationMs: 'amount?' },
  /** Chance to inflict the status on the attacker (or self) when hit. */
  statusWhenHit: { status: 'status', chance: 'amount', trigger: 'statusTrigger?', durationMs: 'amount?' },
  statusOnSkill: {
    skillId: 'skillId',
    status: 'status',
    chance: 'amount',
    trigger: 'statusTrigger?',
    durationMs: 'amount?'
  },
  /** Resistance to a status: 10,000 is immunity. */
  statusResistance: { status: 'status', chance: 'amount' },
  /** Chance of Coma (HP to 1) on any attack. */
  comaVsRace: { race: 'race', chance: 'amount' },
  comaVsClass: { class: 'class', chance: 'amount' },
  breakEnemyWeaponChance: { chance: 'amount' },
  breakEnemyArmorChance: { chance: 'amount' },
  /** Chance that a normal attack turns the monster into another one. */
  changeMonsterChance: { chance: 'amount' },

  // Automatic skill casts
  autoCastOnAttack: {
    skillId: 'skillId',
    level: 'amount',
    chance: 'amount',
    trigger: 'attackTrigger',
    options: 'autoCast'
  },
  autoCastWhenHit: {
    skillId: 'skillId',
    level: 'amount',
    chance: 'amount',
    trigger: 'attackTrigger',
    options: 'autoCast'
  },
  /** Using `triggerSkillId` may cast `skillId`. */
  autoCastOnSkill: {
    triggerSkillId: 'skillId',
    skillId: 'skillId',
    level: 'amount',
    chance: 'amount',
    options: 'autoCast'
  },

  // Drain and gain
  /** Each normal attack restores a flat amount. */
  gainPerHit: { resource: 'resource', value: 'amount', race: 'race?', class: 'class?' },
  /** Chance to restore `percent` of the damage dealt. */
  drain: { resource: 'resource', chance: 'amount', percent: 'amount' },
  /** Chance to burn `percent` of the enemy's HP or SP. */
  vanish: { resource: 'resource', chance: 'amount', percent: 'amount', trigger: 'attackTrigger?' },
  /** Killing with a melee physical attack restores a flat amount. */
  gainOnKill: { resource: 'resource', value: 'amount', race: 'race?' },
  gainOnRangedKill: { resource: 'resource', value: 'amount' },
  gainOnMagicKill: { resource: 'resource', value: 'amount' },

  // Rewards
  expPercentVsRace: { race: 'race', percent: 'amount' },
  expPercentVsClass: { class: 'class', percent: 'amount' },
  dropRatePercentVsRace: { race: 'race', percent: 'amount' },
  dropRatePercentVsClass: { class: 'class', percent: 'amount' },
  /**
   * Killed monsters may also drop `itemId`; limited to a race, class or monster when given.
   * A negative chance means "monster level based": chance = -chance × (monster level ÷ 10) + 1.
   */
  extraDrop: { itemId: 'itemId', chance: 'amount', race: 'race?', class: 'class?', mobId: 'mobId?' },
  /** Killed monsters may also drop one item of the group. */
  extraGroupDrop: { itemGroup: 'itemGroup', chance: 'amount', race: 'race?', class: 'class?' },
  /** Chance to gain 1 to `maxZeny` zeny per kill; a negative `maxZeny` means that many zeny × monster level. */
  zenyOnKill: { maxZeny: 'amount', chance: 'amount' },
  stealRate: { chance: 'amount' }
} as const satisfies Record<string, Record<string, FieldKind>>

export type BonusKind = keyof typeof BONUS_SHAPES

type RequiredFields<S> = { -readonly [K in keyof S as S[K] extends keyof FieldTypes ? K : never]: FieldTypes[S[K] & keyof FieldTypes] }
type OptionalFields<S> = {
  -readonly [K in keyof S as S[K] extends `${string}?` ? K : never]?: S[K] extends `${infer F extends keyof FieldTypes}?`
    ? FieldTypes[F]
    : never
}

/** One passive bonus: `{ kind: 'damageReductionFromRace', race: 'Angel', percent: 30 }`. */
export type BonusEffect = {
  [K in BonusKind]: { kind: K } & RequiredFields<(typeof BONUS_SHAPES)[K]> & OptionalFields<(typeof BONUS_SHAPES)[K]>
}[BonusKind]

/** Things that happen at a moment (using an item) or that are more than a plain bonus. */
export type ActionEffect =
  /** The character can use this skill at this level while the item is worn. */
  | { kind: 'grantSkill'; skillId: number; level: Amount }
  /**
   * A temporary set of effects: with `chance`, on the trigger, `effects` apply for `durationMs`.
   * `onSkill` triggers when `skillId` is used.
   */
  | {
      kind: 'timedBonus'
      on: 'attack' | 'hit' | 'skill'
      chance: Amount
      durationMs: Amount
      trigger?: AttackTrigger
      skillId?: number
      effects: Effect[]
    }
  /** Healing item: the amounts are raised by the user's VIT / INT, item-heal skills and item-heal bonuses. */
  | { kind: 'itemHeal'; hp: Amount; sp: Amount }
  /** Restores (or with negative values removes) a percentage of maximum HP / SP. */
  | { kind: 'percentHeal'; hp: Amount; sp: Amount }
  /** Restores exact amounts, with no modifiers. */
  | { kind: 'heal'; hp: Amount; sp: Amount }
  /**
   * Starts a status on the user. `values` are the status's own parameters (up to four) and `chance` is out of
   * 10,000. A duration of -1 means until removed.
   */
  | { kind: 'startStatus'; status: string; durationMs: Amount; values: Amount[]; chance: Amount }
  | { kind: 'endStatus'; status: string }
  /** Casts a skill as if the user knew it (scrolls and the like). */
  | { kind: 'castSkill'; skillId: number; level: Amount }
  /** Gives items; `rentalSeconds` is set for items that expire. */
  | { kind: 'giveItem'; itemId: number; amount: Amount; rentalSeconds?: Amount }
  /** A box: opening it rolls the item group of that name in `item-groups.json` (rAthena `getgroupitem`). */
  | { kind: 'openGroup'; group: string }
  /** Taming item: tries to catch a pet. Without `mobId`, `pets.json` says which monster the item catches. */
  | { kind: 'tamePet'; mobId?: number }
  | { kind: 'hireMercenary'; mercenaryId: number; durationMs: Amount }

/** One translated statement of an item script; `when` limits it to characters that meet the condition. */
export type Effect = (BonusEffect | ActionEffect) & { when?: Condition }
