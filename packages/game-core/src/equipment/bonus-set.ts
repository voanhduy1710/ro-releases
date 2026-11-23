import { STATS } from '@ro-idle/game-data'
import type { Amount, AttackTrigger, BonusEffect, BonusKind, Element, Stat } from '@ro-idle/game-data'
import { BONUS_HOMES } from './bonus-homes.ts'
import type {
  BonusHome,
  BonusSource,
  ElementKind,
  FlagKind,
  KeyedKind,
  RecordKind,
  TotalKind,
  TriggeredKind
} from './bonus-homes.ts'

/**
 * Everything worn gear, cards, combos and refine add to a character, summed up. Built by `collectBonuses`.
 *
 * It is saved inside every `Combatant`, so it is plain JSON data and leaves out whatever is empty: a monster's set
 * is just `{ untranslated: [] }`. Read it through the functions below, which answer 0 / false / an empty list for
 * anything that is not there.
 *
 * Values are in the units of the item scripts: `crit` 1 is 1% (the reference stores it ×10), `perfectDodge` 1 is
 * 1%, `aspdPercent` 10 is 10% faster, percentages are plain (30 = 30%), chances are out of 10,000.
 */
export type BonusSet = {
  /** Bonuses of all gear, cards and combos, except what the next two tables take. */
  main?: BonusTable
  /**
   * What the weapon in the left hand of a dual wielder (and its cards) gives to that hand only: `atk`,
   * `attackElement`, `attackRange`, physical damage by race / element / size / class / monster, ignore-defence and
   * defence-ratio rules, `gainPerHit`, `drain`. Its other bonuses are in `main`.
   */
  leftWeapon?: BonusTable
  /**
   * What the ammunition gives to attacks that use it: `hit`, `crit` and `critRanged` (both count as critical for
   * those attacks), `attackElement`, `attackRange`, physical damage by race / element / size / class,
   * `statusOnAttack`. Its other bonuses are ignored, as in the reference.
   */
  ammo?: BonusTable
  refine?: RefineBonus
  /** Skills usable while the gear is worn: skill id to level. */
  grantedSkills?: Record<number, number>
  /** Ids of worn items whose effects could only be partly translated from the reference. */
  untranslated: number[]
  /**
   * Ids of worn items and cards, and of the items of complete combos, whose translated timed bonuses (autobonus) are
   * skipped until the status engine exists (stage 5 Task 1). Left out when there are none.
   */
  inactive?: number[]
}

/** One group of bonuses; which field a kind lives in is listed in `BONUS_HOMES`. */
export type BonusTable = {
  totals?: Partial<Record<TotalKind, number>>
  flags?: Partial<Record<FlagKind, true>>
  elements?: Partial<Record<ElementKind, Element>>
  /** Kind to key to number. Keys are races, elements, sizes, classes (each also `All`), stats, ids, names. */
  keyed?: Partial<Record<KeyedKind, Record<string, number>>>
  /** Keyed bonuses that only count for some attacks. */
  triggered?: Partial<Record<TriggeredKind, TriggeredModifier[]>>
  records?: { [K in RecordKind]?: ResolvedBonus<K>[] }
}

export type TriggeredModifier = { key: string; value: number; trigger: AttackTrigger }

/** Refine bonuses of the worn gear (reference/src/map/status.cpp:3956-3957, 3985-3986, 4013-4014, 4096). */
export type RefineBonus = {
  /** Flat attack of the right-hand weapon's refine level; added after defence, not part of weapon attack. */
  weaponAtk: number
  /** Over the safe limit: each hit adds a random 1 to this much damage; 0 for none. */
  weaponOverRefine: number
  leftWeaponAtk: number
  leftWeaponOverRefine: number
  /** Hard defence from all refined armour pieces together, already rounded as the reference rounds it. */
  armorDef: number
}

type Resolve<T> = { [F in keyof T]: Exclude<T[F], undefined> extends Amount ? number : T[F] }

/** The fields of one bonus kind with every amount worked out to a number. */
export type ResolvedBonus<K extends BonusKind> = Resolve<Omit<Extract<BonusEffect, { kind: K }>, 'kind' | 'when'>>

/** A bonus ready to be added: `{ kind: 'damageReductionFromRace', race: 'Angel', percent: 30 }`. */
export type ResolvedBonusEffect = { [K in BonusKind]: { kind: K } & ResolvedBonus<K> }[BonusKind]

/** What kind of attack is being worked out, for bonuses limited by a trigger. */
export type AttackKind = {
  range: 'melee' | 'ranged'
  type: 'weapon' | 'magic' | 'misc'
  /** False for a normal attack. */
  skill: boolean
}

export function emptyBonusSet(): BonusSet {
  return { untranslated: [] }
}

/** True when the trigger covers the attack: its range, its type and normal-or-skill must all match (battle.cpp:881). */
export function triggerMatches(trigger: AttackTrigger, attack: AttackKind): boolean {
  return (
    (attack.range === 'melee' ? trigger.melee : trigger.ranged) &&
    trigger[attack.type] &&
    (attack.skill ? trigger.skills : trigger.normalAttacks)
  )
}

/** The key a keyed bonus is stored under. */
function keyOf(home: BonusHome & { in: 'keyed' }, fields: Record<string, unknown>): string {
  for (const field of home.key) {
    const value = fields[field]
    if (value !== undefined) return home.key.length > 1 ? `${field}:${String(value)}` : String(value)
  }
  return 'All'
}

function addKeyed(table: BonusTable, kind: KeyedKind, key: string, value: number, flag: boolean): void {
  const keyed = (table.keyed ??= {})
  const entries = (keyed[kind] ??= {})
  entries[key] = flag ? 1 : (entries[key] ?? 0) + value
}

/**
 * Adds one bonus to a set that is being built. This changes `set`; only call it on a set you made yourself
 * (`emptyBonusSet()`), never on one taken from the game state.
 */
export function addBonus(set: BonusSet, source: BonusSource, bonus: ResolvedBonusEffect): void {
  const table = (set[source] ??= {})
  const fields: Record<string, unknown> = bonus
  const kind = bonus.kind
  const home: BonusHome = BONUS_HOMES[kind]
  switch (home.in) {
    case 'totals': {
      const totals: Partial<Record<BonusKind, number>> = (table.totals ??= {})
      const value = Number(fields[home.field])
      const before = totals[kind] ?? 0
      totals[kind] = home.combine === 'sum' ? before + value : home.combine === 'max' ? Math.max(before, value) : value
      return
    }
    case 'flags': {
      const flags: Partial<Record<BonusKind, true>> = (table.flags ??= {})
      flags[kind] = true
      return
    }
    case 'elements': {
      const elements: Partial<Record<BonusKind, Element>> = (table.elements ??= {})
      if (fields.element !== 'All') elements[kind] = fields.element as Element
      return
    }
    case 'keyed': {
      const key = keyOf(home, fields)
      const value = home.field === null ? 1 : Number(fields[home.field])
      const trigger = fields.trigger as AttackTrigger | undefined
      if (trigger === undefined) addKeyed(table, kind as KeyedKind, key, value, home.field === null)
      else {
        const triggered: Partial<Record<BonusKind, TriggeredModifier[]>> = (table.triggered ??= {})
        ;(triggered[kind] ??= []).push({ key, value, trigger: { ...trigger } })
      }
      return
    }
    case 'stats':
      for (const stat of STATS) addKeyed(table, 'stat', stat, Number(fields.value), false)
      return
    case 'records': {
      const records: Partial<Record<BonusKind, unknown[]>> = (table.records ??= {})
      const { kind: _kind, ...record } = fields
      ;(records[kind] ??= []).push(copyOf(record))
      return
    }
  }
}

/** Copies a record so the set shares nothing with the game data it was read from. */
function copyOf<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

// ---- Reading ----

/** A summed (or highest / latest) bonus: `bonusValue(set, 'maxHpPercent')`. 0 when there is none. */
export function bonusValue(set: BonusSet, kind: TotalKind, source: BonusSource = 'main'): number {
  return set[source]?.totals?.[kind] ?? 0
}

/** An on / off bonus: `hasBonus(set, 'ignoreSizePenalty')`. */
export function hasBonus(set: BonusSet, kind: FlagKind, source: BonusSource = 'main'): boolean {
  return set[source]?.flags?.[kind] === true
}

/** The element the gear gives to attacks (`attackElement`) or to the armour (`armorElement`), if any. */
export function bonusElement(set: BonusSet, kind: ElementKind, source: BonusSource = 'main'): Element | undefined {
  return set[source]?.elements?.[kind]
}

/** A keyed bonus for exactly this key, without the `All` entry: `modifierExactly(set, 'castTimePercent', 'All')`. */
export function modifierExactly(
  set: BonusSet,
  kind: KeyedKind,
  key: string | number,
  source: BonusSource = 'main'
): number {
  return set[source]?.keyed?.[kind]?.[String(key)] ?? 0
}

/**
 * A keyed bonus for a target: the entry for `key` plus the entry for `All`, as the reference adds them
 * (`addrace[race] + addrace[RC_ALL]`). `modifierFor(set, 'physicalDamageVsRace', 'Demon')`,
 * `modifierFor(set, 'skillDamagePercent', skillId)`, `modifierFor(set, 'stat', 'str')`.
 *
 * Give `attack` to include bonuses limited to some attacks (`damageReductionFromElement` against ranged magic,
 * say); without it only the unlimited ones count. A yes / no kind answers 1 or more for yes; see `appliesTo`.
 */
export function modifierFor(
  set: BonusSet,
  kind: KeyedKind,
  key: string | number,
  attack?: AttackKind,
  source: BonusSource = 'main'
): number {
  const name = String(key)
  const entries = set[source]?.keyed?.[kind]
  let total = (entries?.[name] ?? 0) + (name === 'All' ? 0 : (entries?.All ?? 0))
  if (attack !== undefined) {
    const triggered: Partial<Record<KeyedKind, TriggeredModifier[]>> | undefined = set[source]?.triggered
    for (const entry of triggered?.[kind] ?? []) {
      if ((entry.key === name || entry.key === 'All') && triggerMatches(entry.trigger, attack)) total += entry.value
    }
  }
  return total
}

/** A yes / no keyed bonus: `appliesTo(set, 'ignoreDefVsRace', 'Demihuman')` (true for the race itself or `All`). */
export function appliesTo(set: BonusSet, kind: KeyedKind, key: string | number, source: BonusSource = 'main'): boolean {
  return modifierFor(set, kind, key, undefined, source) > 0
}

/** Stat points from gear, cards and combos (`stat` and `allStats` together). */
export function statBonus(set: BonusSet, stat: Stat): number {
  return modifierExactly(set, 'stat', stat)
}

/**
 * The bonuses that are kept whole, one entry each: on-attack and when-hit statuses, automatic casts, drains,
 * extra drops and the like. Nothing fires them yet; they are stored for the stages that will.
 */
export function bonusRecords<K extends RecordKind>(
  set: BonusSet,
  kind: K,
  source: BonusSource = 'main'
): readonly ResolvedBonus<K>[] {
  const records: { [R in RecordKind]?: ResolvedBonus<R>[] } | undefined = set[source]?.records
  return records?.[kind] ?? []
}

const NO_REFINE: RefineBonus = Object.freeze({
  weaponAtk: 0,
  weaponOverRefine: 0,
  leftWeaponAtk: 0,
  leftWeaponOverRefine: 0,
  armorDef: 0
})

export function refineBonus(set: BonusSet): RefineBonus {
  return set.refine ?? NO_REFINE
}

/** Level of a skill the gear lends; 0 when it lends none. */
export function grantedSkillLevel(set: BonusSet, skillId: number): number {
  return set.grantedSkills?.[skillId] ?? 0
}
