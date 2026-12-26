import type { BONUS_SHAPES, BonusKind } from '@ro-idle/game-data'

/**
 * Where each `BonusKind` of game-data is kept inside a `BonusTable`, and how two bonuses of the same kind combine.
 * The table below must name every kind: a kind added to `BONUS_SHAPES` without a line here does not compile, and a
 * test adds one sample of every kind and checks that it can be read back.
 *
 * How bonuses combine is copied from `pc_bonus` … `pc_bonus5` (reference/src/map/pc.cpp:3725-5420).
 */
export type BonusHome =
  /** One number per kind. `sum` adds up; `max` keeps the highest; `last` keeps the one gathered last. */
  | { in: 'totals'; field: string; combine: 'sum' | 'max' | 'last' }
  /** On or off. */
  | { in: 'flags' }
  /** An element; the one gathered last wins (pc.cpp:3879-3909 assign, they do not add). */
  | { in: 'elements' }
  /**
   * One number per key (a race, element, size, class, skill id …). The key is the first of `key` the bonus carries,
   * or `All` when it carries none; with several possible key fields the key is written `field:value`.
   * `field` null means the bonus is a plain yes for that key and is stored as 1.
   */
  | { in: 'keyed'; key: readonly string[]; field: string | null }
  /** `allStats`: added to every key of the `stat` table. */
  | { in: 'stats' }
  /** Kept whole, one entry per bonus, with its amounts worked out. */
  | { in: 'records' }

/**
 * Says that no rule reads this kind: it is stored and does nothing in this version. This is the one place that knows
 * it, and it cannot fall behind the rules: the reading functions of `bonus-set.ts` do not accept a marked kind, so a
 * rule that starts to read one compiles only after the mark is taken off here, and `effect-use.test.ts` fails when a
 * kind without the mark is read nowhere. The app's note for the player (`effect-use.ts`) follows from it.
 */
const unread = <H extends BonusHome>(home: H): H & { readonly unread: true } => ({ ...home, unread: true })

const sum = <F extends string>(field: F) => ({ in: 'totals', field, combine: 'sum' }) as const
const highest = <F extends string>(field: F) => ({ in: 'totals', field, combine: 'max' }) as const
const latest = <F extends string>(field: F) => ({ in: 'totals', field, combine: 'last' }) as const
const by = (key: string | readonly string[], field: string) =>
  ({ in: 'keyed', key: typeof key === 'string' ? [key] : key, field }) as const
const flagBy = (key: string) => ({ in: 'keyed', key: [key], field: null }) as const
const FLAG = { in: 'flags' } as const
const ELEMENT = { in: 'elements' } as const
const RECORD = { in: 'records' } as const

export const BONUS_HOMES = {
  // Stats
  stat: by('stat', 'value'),
  allStats: { in: 'stats' },
  maxHp: sum('value'),
  maxHpPercent: sum('percent'),
  maxSp: sum('value'),
  maxSpPercent: sum('percent'),
  baseAtk: sum('value'),
  atk: sum('value'),
  matk: sum('value'),
  matkPercent: sum('percent'),
  def: sum('value'),
  defPercent: sum('percent'),
  softDef: sum('value'),
  softDefPercent: sum('percent'),
  mdef: sum('value'),
  mdefPercent: sum('percent'),
  softMdef: sum('value'),
  softMdefPercent: sum('percent'),
  hit: sum('value'),
  hitPercent: sum('percent'),
  flee: sum('value'),
  fleePercent: sum('percent'),
  perfectDodge: sum('value'),
  crit: sum('value'),
  critRanged: sum('value'),
  critVsRace: by('race', 'value'),
  critDamagePercent: sum('percent'),
  perfectHitPercent: highest('percent'), // pc.cpp:4063
  perfectHitAddPercent: sum('percent'),
  doubleAttackPercent: highest('percent'), // pc.cpp:4004
  aspd: sum('value'),
  aspdPercent: sum('percent'),
  moveSpeedPercent: unread(highest('percent')), // pc.cpp:3964
  moveSpeedAddPercent: unread(sum('percent')),
  attackRange: sum('value'),
  maxWeight: sum('value'),

  // Recovery
  hpRegenPercent: unread(sum('percent')),
  spRegenPercent: unread(sum('percent')),
  gainOverTime: unread(RECORD),
  lossOverTime: unread(RECORD),
  noRegen: unread(flagBy('resource')),
  spCostPercent: sum('percent'),
  skillSpCostReduction: by('skillId', 'value'),
  healPowerPercent: unread(sum('percent')),
  healReceivedPercent: unread(sum('percent')),
  skillHealPercent: by('skillId', 'percent'),
  skillHealReceivedPercent: by('skillId', 'percent'),
  itemHealPercent: by(['itemId', 'itemGroup'], 'percent'),
  fullRecoveryOnRevive: unread(FLAG),

  // Casting
  castTimePercent: by('skillId', 'percent'),
  skillDelayPercent: sum('percent'),
  uninterruptibleCast: FLAG,
  noGemstones: FLAG,

  // Damage dealt
  skillDamagePercent: by('skillId', 'percent'),
  meleeDamagePercent: sum('percent'),
  rangedDamagePercent: sum('percent'),
  physicalDamageVsRace: by('race', 'percent'),
  physicalDamageVsElement: by('element', 'percent'),
  physicalDamageVsSize: by('size', 'percent'),
  physicalDamageVsClass: by('class', 'percent'),
  physicalDamageVsMonster: by('mobId', 'percent'),
  magicDamageVsRace: by('race', 'percent'),
  magicDamageVsElement: by('element', 'percent'),
  magicDamageVsSize: by('size', 'percent'),
  magicDamageVsClass: by('class', 'percent'),
  magicElementDamagePercent: by('element', 'percent'),
  damageVsRaceGroup: by('raceGroup', 'percent'),
  attackElement: ELEMENT,
  ignoreSizePenalty: FLAG,
  ignoreDefVsRace: flagBy('race'),
  ignoreDefVsElement: flagBy('element'),
  ignoreDefVsClass: flagBy('class'),
  ignoreMdefVsRace: flagBy('race'),
  ignoreDefPercentVsRace: by('race', 'percent'),
  ignoreDefPercentVsClass: by('class', 'percent'),
  ignoreMdefPercentVsRace: by('race', 'percent'),
  ignoreMdefPercentVsClass: by('class', 'percent'),
  defRatioDamageVsRace: flagBy('race'),
  defRatioDamageVsClass: flagBy('class'),
  splashRadius: unread(highest('radius')), // pc.cpp:4196
  skillKnockback: unread(by('skillId', 'cells')),

  // Damage taken
  damageReductionFromRace: by('race', 'percent'),
  damageReductionFromElement: by('element', 'percent'),
  damageReductionFromSize: by('size', 'percent'),
  damageReductionFromClass: by('class', 'percent'),
  damageReductionFromMonster: by('mobId', 'percent'),
  damageReductionFromRaceGroup: by('raceGroup', 'percent'),
  damageReductionFromSkill: by('skillId', 'percent'),
  meleeDamageReduction: sum('percent'),
  rangedDamageReduction: sum('percent'),
  magicDamageReduction: sum('percent'),
  miscDamageReduction: sum('percent'),
  physicalImmunityPercent: sum('percent'),
  magicImmunityPercent: sum('percent'),
  critDefense: sum('percent'),
  armorElement: ELEMENT,
  meleeReflectPercent: unread(sum('percent')),
  rangedReflectPercent: unread(sum('percent')),
  magicReflectChance: unread(sum('chance')),
  noKnockback: unread(FLAG),
  noFlinch: unread(FLAG),
  seeHidden: unread(FLAG),
  unbreakable: flagBy('gear'),
  breakResistancePercent: sum('percent'),

  // Status effects
  statusOnAttack: unread(RECORD),
  statusWhenHit: unread(RECORD),
  statusOnSkill: unread(RECORD),
  statusResistance: by('status', 'chance'),
  comaVsRace: unread(by('race', 'chance')),
  comaVsClass: unread(by('class', 'chance')),
  breakEnemyWeaponChance: unread(sum('chance')),
  breakEnemyArmorChance: unread(sum('chance')),
  changeMonsterChance: unread(latest('chance')), // pc.cpp:4284

  // Automatic skill casts
  autoCastOnAttack: unread(RECORD),
  autoCastWhenHit: unread(RECORD),
  autoCastOnSkill: unread(RECORD),

  // Drain and gain
  gainPerHit: unread(RECORD),
  drain: unread(RECORD),
  vanish: unread(RECORD),
  gainOnKill: unread(RECORD),
  gainOnRangedKill: unread(by('resource', 'value')),
  gainOnMagicKill: unread(by('resource', 'value')),

  // Rewards
  expPercentVsRace: unread(by('race', 'percent')),
  expPercentVsClass: unread(by('class', 'percent')),
  dropRatePercentVsRace: unread(by('race', 'percent')),
  dropRatePercentVsClass: unread(by('class', 'percent')),
  extraDrop: unread(RECORD),
  extraGroupDrop: unread(RECORD),
  zenyOnKill: unread(RECORD),
  stealRate: sum('chance')
} as const satisfies Record<BonusKind, BonusHome>

type KindsIn<Place extends BonusHome['in']> = {
  [K in BonusKind]: (typeof BONUS_HOMES)[K] extends { in: Place } ? K : never
}[BonusKind]

/** The kinds no rule reads (`unread` above). */
export type UnreadBonusKind = {
  [K in BonusKind]: (typeof BONUS_HOMES)[K] extends { unread: true } ? K : never
}[BonusKind]
/** Those of `Kind` that a rule may read. */
export type ReadKind<Kind extends BonusKind> = Exclude<Kind, UnreadBonusKind>

export type TotalKind = KindsIn<'totals'>
export type FlagKind = KindsIn<'flags'>
export type ElementKind = KindsIn<'elements'>
export type KeyedKind = KindsIn<'keyed'>
export type RecordKind = KindsIn<'records'>
/** Keyed kinds whose bonus may be limited to some attacks by a `trigger`. */
export type TriggeredKind = {
  [K in KeyedKind]: 'trigger' extends keyof (typeof BONUS_SHAPES)[K] ? K : never
}[KeyedKind]

/** What carried a bonus: ordinary gear, the weapon in the left hand of a dual wielder, or the ammunition. */
export type BonusSource = 'main' | 'leftWeapon' | 'ammo'

type Destination = BonusSource | 'drop'

/**
 * Bonuses the reference treats differently when they sit on a left-hand weapon (or a card in it) or on ammunition.
 * Not listed: a left-hand weapon's bonus counts like any other gear's, and ammunition's bonus is ignored
 * (the `lr_flag` checks all through pc.cpp:3725-5420).
 */
const ROUTES: Partial<Record<BonusKind, { leftWeapon?: Destination; ammo?: Destination }>> = {
  atk: { leftWeapon: 'leftWeapon' }, // pc.cpp:3752-3771
  attackElement: { leftWeapon: 'leftWeapon', ammo: 'ammo' }, // pc.cpp:3879-3906
  attackRange: { leftWeapon: 'leftWeapon', ammo: 'ammo' }, // pc.cpp:3943-3963
  hit: { ammo: 'ammo' }, // pc.cpp:3817-3824
  crit: { ammo: 'ammo' }, // pc.cpp:3836-3843
  critRanged: { ammo: 'ammo' }, // pc.cpp:4450-4455
  doubleAttackPercent: { leftWeapon: 'drop' }, // pc.cpp:4004
  ignoreDefVsRace: { leftWeapon: 'leftWeapon' }, // pc.cpp:4016-4036
  ignoreDefVsElement: { leftWeapon: 'leftWeapon' },
  ignoreDefVsClass: { leftWeapon: 'leftWeapon' },
  defRatioDamageVsRace: { leftWeapon: 'leftWeapon' }, // pc.cpp:4075-4095
  defRatioDamageVsClass: { leftWeapon: 'leftWeapon' },
  splashRadius: { ammo: 'main' }, // pc.cpp:4196, no hand check
  physicalDamageVsRace: { leftWeapon: 'leftWeapon', ammo: 'ammo' }, // pc.cpp:4505-4538
  physicalDamageVsElement: { leftWeapon: 'leftWeapon', ammo: 'ammo' },
  physicalDamageVsSize: { leftWeapon: 'leftWeapon', ammo: 'ammo' },
  physicalDamageVsClass: { leftWeapon: 'leftWeapon', ammo: 'ammo' },
  physicalDamageVsMonster: { leftWeapon: 'leftWeapon', ammo: 'leftWeapon' }, // pc.cpp:4598
  statusOnAttack: { ammo: 'ammo' }, // pc.cpp:4556, 5208, 5332
  gainPerHit: { leftWeapon: 'leftWeapon' }, // pc.cpp:4349-4366, 4899-4932
  drain: { leftWeapon: 'leftWeapon' }, // pc.cpp:4639-4656
  gainOnKill: { leftWeapon: 'drop' }, // pc.cpp:4367-4374
  gainOnRangedKill: { leftWeapon: 'drop' }, // pc.cpp:4375-4382
  gainOnMagicKill: { leftWeapon: 'drop' } // pc.cpp:4383-4390
}

/** Which table of the `BonusSet` a bonus goes to, or `drop` when the reference ignores it from that source. */
export function destinationOf(kind: BonusKind, source: BonusSource, fields: Record<string, unknown>): Destination {
  if (source === 'main') return 'main'
  if (source === 'leftWeapon') {
    // The forms with a trigger, and SP gain against one race, are not kept per hand (pc.cpp:5225, 4866).
    if (kind === 'physicalDamageVsElement' && fields.trigger !== undefined) return 'main'
    if (kind === 'gainOnKill' && fields.race !== undefined) return 'main'
    return ROUTES[kind]?.leftWeapon ?? 'main'
  }
  if (kind === 'physicalDamageVsElement' && fields.trigger !== undefined) return 'drop'
  return ROUTES[kind]?.ammo ?? 'drop'
}
