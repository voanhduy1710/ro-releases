import { BONUS_SHAPES, STATS } from '@ro-idle/game-data'
import type { AttackTrigger, BonusKind } from '@ro-idle/game-data'
import { describe, expect, it } from 'vitest'
import { BONUS_HOMES } from './bonus-homes.ts'
import type { BonusHome, ElementKind, FlagKind, KeyedKind, RecordKind, TotalKind } from './bonus-homes.ts'
import {
  addBonus,
  appliesTo,
  bonusElement,
  bonusValue,
  emptyBonusSet,
  grantedSkillLevel,
  hasBonus,
  modifierExactly,
  modifierFor,
  refineBonus,
  statBonus,
  triggerMatches
} from './bonus-set.ts'
import type { AttackKind, BonusSet, ResolvedBonusEffect } from './bonus-set.ts'
import { stored } from './test-kit.ts'

const MELEE_HIT: AttackKind = { range: 'melee', type: 'weapon', skill: false }
const RANGED_SPELL: AttackKind = { range: 'ranged', type: 'magic', skill: true }
const ON_MELEE_HITS: AttackTrigger = {
  melee: true,
  ranged: false,
  weapon: true,
  magic: false,
  misc: false,
  normalAttacks: true,
  skills: false
}

/** A value for each kind of field a bonus can carry. */
const SAMPLE_VALUES: Record<string, unknown> = {
  amount: 7,
  stat: 'str',
  race: 'Demon',
  element: 'Fire',
  size: 'Large',
  class: 'Boss',
  raceGroup: 'Goblin',
  status: 'Stun',
  skillId: 5,
  itemId: 501,
  mobId: 1002,
  itemGroup: 'Potion',
  resource: 'hp',
  gear: 'armor',
  attackTrigger: ON_MELEE_HITS,
  statusTrigger: { on: 'target', melee: true, ranged: true, weapon: true, magic: false, misc: false },
  autoCast: { castOn: 'auto', randomLevel: false }
}

/** Builds a bonus of the kind straight from its shape, with or without its optional fields. */
function sample(kind: BonusKind, withOptional: boolean): ResolvedBonusEffect {
  const fields: Record<string, unknown> = { kind }
  for (const [field, fieldKind] of Object.entries(BONUS_SHAPES[kind] as Record<string, string>)) {
    const optional = fieldKind.endsWith('?')
    if (optional && !withOptional) continue
    const value = SAMPLE_VALUES[optional ? fieldKind.slice(0, -1) : fieldKind]
    expect(value, `no sample value for field kind ${fieldKind}`).toBeDefined()
    fields[field] = value
  }
  return fields as ResolvedBonusEffect
}

/** Reads a sample bonus back through the reading functions; the answer shows it has a home. */
function readBack(set: BonusSet, bonus: ResolvedBonusEffect): unknown {
  const fields: Record<string, unknown> = bonus
  const home: BonusHome = BONUS_HOMES[bonus.kind]
  switch (home.in) {
    case 'totals':
      return stored.value(set, bonus.kind as TotalKind)
    case 'flags':
      return stored.has(set, bonus.kind as FlagKind)
    case 'elements':
      return bonusElement(set, bonus.kind as ElementKind)
    case 'stats':
      return STATS.map((stat) => statBonus(set, stat))
    case 'records':
      return stored.records(set, bonus.kind as RecordKind)
    case 'keyed': {
      const present = home.key.find((field) => fields[field] !== undefined)
      const key = present === undefined ? 'All' : home.key.length > 1 ? `${present}:${String(fields[present])}` : String(fields[present])
      const kind = bonus.kind as KeyedKind
      if (fields.trigger !== undefined) return stored.modifier(set, kind, key, MELEE_HIT)
      return home.field === null ? stored.modifier(set, kind, key) > 0 : stored.modifier(set, kind, key)
    }
  }
}

function expectedReading(bonus: ResolvedBonusEffect): unknown {
  const home: BonusHome = BONUS_HOMES[bonus.kind]
  if (home.in === 'totals') return 7
  if (home.in === 'flags') return true
  if (home.in === 'elements') return 'Fire'
  if (home.in === 'stats') return [7, 7, 7, 7, 7, 7]
  if (home.in === 'keyed') return home.field === null ? true : 7
  const { kind: _kind, ...record } = bonus
  return [record]
}

describe('BonusSet has a home for every bonus kind of game-data', () => {
  const kinds = Object.keys(BONUS_SHAPES) as BonusKind[]

  it('lists exactly the kinds of BONUS_SHAPES', () => {
    expect(Object.keys(BONUS_HOMES).sort()).toEqual([...kinds].sort())
  })

  it('names only fields the kind really has', () => {
    for (const kind of kinds) {
      const home: BonusHome = BONUS_HOMES[kind]
      const shape: Record<string, string> = BONUS_SHAPES[kind]
      if (home.in === 'totals') expect(shape[home.field], kind).toBe('amount')
      if (home.in === 'flags') expect(Object.keys(shape), kind).toEqual([])
      if (home.in === 'elements') expect(shape.element, kind).toBe('element')
      if (home.in === 'keyed') {
        for (const key of home.key) expect(shape[key], `${kind}.${key}`).toBeDefined()
        if (home.field !== null) expect(shape[home.field], kind).toBe('amount')
      }
    }
  })

  it.each(kinds)('%s is stored and can be read back', (kind) => {
    for (const withOptional of [true, false]) {
      const bonus = sample(kind, withOptional)
      const set = emptyBonusSet()
      addBonus(set, 'main', bonus)
      expect(set, 'the bonus left no trace').not.toEqual(emptyBonusSet())
      expect(readBack(set, bonus)).toEqual(expectedReading(bonus))
      expect(JSON.parse(JSON.stringify(set)), 'the set must be plain JSON data').toEqual(set)
    }
  })
})

describe('combining bonuses', () => {
  it('adds up ordinary bonuses', () => {
    const set = emptyBonusSet()
    addBonus(set, 'main', { kind: 'maxHpPercent', percent: 10 })
    addBonus(set, 'main', { kind: 'maxHpPercent', percent: -3 })
    expect(bonusValue(set, 'maxHpPercent')).toBe(7)
  })

  it('keeps only the highest where the reference does', () => {
    const set = emptyBonusSet()
    for (const percent of [5, 25, 10]) addBonus(set, 'main', { kind: 'doubleAttackPercent', percent })
    expect(bonusValue(set, 'doubleAttackPercent')).toBe(25)
  })

  it('keeps the element gathered last', () => {
    const set = emptyBonusSet()
    addBonus(set, 'main', { kind: 'attackElement', element: 'Fire' })
    addBonus(set, 'main', { kind: 'attackElement', element: 'Water' })
    expect(bonusElement(set, 'attackElement')).toBe('Water')
  })

  it('puts allStats and single stats in one table', () => {
    const set = emptyBonusSet()
    addBonus(set, 'main', { kind: 'allStats', value: 2 })
    addBonus(set, 'main', { kind: 'stat', stat: 'dex', value: 3 })
    expect(statBonus(set, 'dex')).toBe(5)
    expect(statBonus(set, 'luk')).toBe(2)
  })

  it('counts an "All" entry for every target', () => {
    const set = emptyBonusSet()
    addBonus(set, 'main', { kind: 'physicalDamageVsRace', race: 'All', percent: 10 })
    addBonus(set, 'main', { kind: 'physicalDamageVsRace', race: 'Demon', percent: 20 })
    expect(modifierFor(set, 'physicalDamageVsRace', 'Demon')).toBe(30)
    expect(modifierFor(set, 'physicalDamageVsRace', 'Angel')).toBe(10)
    expect(modifierFor(set, 'physicalDamageVsRace', 'All')).toBe(10)
    expect(modifierExactly(set, 'physicalDamageVsRace', 'Demon')).toBe(20)
    addBonus(set, 'main', { kind: 'ignoreDefVsClass', class: 'All' })
    expect(appliesTo(set, 'ignoreDefVsClass', 'Boss')).toBe(true)
    expect(appliesTo(set, 'ignoreDefVsRace', 'Demon')).toBe(false)
  })

  it('keeps cast time for all skills and for one skill apart', () => {
    const set = emptyBonusSet()
    addBonus(set, 'main', { kind: 'castTimePercent', percent: -10 })
    addBonus(set, 'main', { kind: 'castTimePercent', skillId: 19, percent: -25 })
    expect(modifierExactly(set, 'castTimePercent', 'All')).toBe(-10)
    expect(modifierExactly(set, 'castTimePercent', 19)).toBe(-25)
    expect(modifierFor(set, 'castTimePercent', 19)).toBe(-35)
  })

  it('counts a bonus limited by a trigger only for attacks the trigger covers', () => {
    const set = emptyBonusSet()
    addBonus(set, 'main', { kind: 'damageReductionFromElement', element: 'Fire', percent: 5 })
    addBonus(set, 'main', { kind: 'damageReductionFromElement', element: 'Fire', percent: 20, trigger: ON_MELEE_HITS })
    expect(modifierFor(set, 'damageReductionFromElement', 'Fire')).toBe(5)
    expect(modifierFor(set, 'damageReductionFromElement', 'Fire', MELEE_HIT)).toBe(25)
    expect(modifierFor(set, 'damageReductionFromElement', 'Fire', RANGED_SPELL)).toBe(5)
    expect(triggerMatches(ON_MELEE_HITS, { ...MELEE_HIT, skill: true })).toBe(false)
  })

  it('keeps the three sources apart', () => {
    const set = emptyBonusSet()
    addBonus(set, 'leftWeapon', { kind: 'atk', value: 10 })
    addBonus(set, 'ammo', { kind: 'attackElement', element: 'Holy' })
    expect(bonusValue(set, 'atk')).toBe(0)
    expect(bonusValue(set, 'atk', 'leftWeapon')).toBe(10)
    expect(bonusElement(set, 'attackElement')).toBeUndefined()
    expect(bonusElement(set, 'attackElement', 'ammo')).toBe('Holy')
  })

  it('does not share stored records with what was passed in', () => {
    const set = emptyBonusSet()
    const trigger = { on: 'target' as const, melee: true, ranged: true, weapon: true, magic: false, misc: false }
    addBonus(set, 'main', { kind: 'statusOnAttack', status: 'Stun', chance: 500, trigger })
    trigger.melee = false
    expect(stored.records(set, 'statusOnAttack')[0]?.trigger?.melee).toBe(true)
  })
})

describe('reading an empty set', () => {
  it('answers zero, false and empty lists', () => {
    const set: BonusSet = { untranslated: [] }
    expect(bonusValue(set, 'hit')).toBe(0)
    expect(hasBonus(set, 'ignoreSizePenalty')).toBe(false)
    expect(bonusElement(set, 'armorElement')).toBeUndefined()
    expect(modifierFor(set, 'damageReductionFromRace', 'Angel', MELEE_HIT)).toBe(0)
    expect(appliesTo(set, 'ignoreDefVsRace', 'Angel')).toBe(false)
    expect(statBonus(set, 'str')).toBe(0)
    expect(stored.records(set, 'autoCastOnAttack')).toEqual([])
    expect(refineBonus(set).weaponAtk).toBe(0)
    expect(grantedSkillLevel(set, 5)).toBe(0)
  })
})
