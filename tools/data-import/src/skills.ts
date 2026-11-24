import {
  AMMO_TYPES,
  ELEMENTS,
  WEAPON_TYPES,
  type AmmoType,
  type Skill,
  type SkillElement,
  type SkillItemCost,
  type SkillRequirements,
  type SkillUnit,
  type WeaponType
} from '@ro-idle/game-data'
import type { NameIndex } from './names.ts'
import { ImportError, type Reference } from './reference.ts'
import type { Report } from './report.ts'
import { bool, enabledKeys, entryName, list, loadYamlDb, mergeRows, num, oneOf, rowSource, str, type YamlRow } from './yaml-db.ts'

const SKILL_DB = 'db/skill_db.yml'
// reference/src/map/skill.hpp:43; skill.cpp:14704-14765 parseNode fills server storage, not MaxLevel.
const SERVER_SKILL_LEVELS = 13

const SKILL_ELEMENTS: readonly SkillElement[] = [...ELEMENTS, 'Weapon', 'Endowed', 'Random']

export function importSkills(ref: Reference, report: Report, items: NameIndex): Skill[] {
  return mergeRows(loadYamlDb(ref, SKILL_DB).rows, 'Id').map((row) => toSkill(row, report, items))
}

function toSkill(row: YamlRow, report: Report, items: NameIndex): Skill {
  const id = num(row, 'Id', 0)
  const aegisName = str(row, 'Name', '')
  const maxLevel = num(row, 'MaxLevel', 0)
  if (id <= 0 || aegisName === '' || maxLevel <= 0) {
    throw new ImportError(rowSource(row), null, `skill ${entryName(row)} has no id, name or max level`)
  }
  const levels = (source: YamlRow, key: string, valueKey: string): number[] => perLevel(source, key, valueKey, SERVER_SKILL_LEVELS)
  const elementNames = perLevelText(row, 'Element', 'Element', SERVER_SKILL_LEVELS, 'Neutral')

  return {
    id,
    aegisName,
    name: str(row, 'Description', aegisName),
    maxLevel,
    type: oneOf(row, 'Type', ['None', 'Weapon', 'Magic', 'Misc'] as const, 'None'),
    targetType: oneOf(row, 'TargetType', ['Passive', 'Attack', 'Ground', 'Self', 'Support', 'Trap'] as const, 'Passive'),
    damageFlags: enabledKeys(row, 'DamageFlags'),
    flags: enabledKeys(row, 'Flags'),
    range: levels(row, 'Range', 'Size'),
    hit: oneOf(row, 'Hit', ['Normal', 'Single', 'Multi_Hit'] as const, 'Normal'),
    hitCount: levels(row, 'HitCount', 'Count'),
    element: elementNames.map((name) => {
      const element = SKILL_ELEMENTS.find((e) => e.toLowerCase() === name.toLowerCase())
      if (element === undefined) throw new ImportError(rowSource(row), null, `skill ${aegisName} has unknown element ${name}`)
      return element
    }),
    splashArea: levels(row, 'SplashArea', 'Area'),
    knockback: levels(row, 'Knockback', 'Amount'),
    activeInstances: levels(row, 'ActiveInstance', 'Max'),
    castInterruptible: bool(row, 'CastCancel', true),
    castDefenseReduction: num(row, 'CastDefenseReduction', 0),
    castTime: levels(row, 'CastTime', 'Time'),
    castTimeFlags: enabledKeys(row,'CastTimeFlags'),
    afterCastDelay: levels(row, 'AfterCastActDelay', 'Time'),
    castDelayFlags: enabledKeys(row,'CastDelayFlags'),
    afterCastWalkDelay: levels(row, 'AfterCastWalkDelay', 'Time'),
    duration1: levels(row, 'Duration1', 'Time'),
    duration2: levels(row, 'Duration2', 'Time'),
    cooldown: levels(row, 'Cooldown', 'Time'),
    requires: requirements(row, SERVER_SKILL_LEVELS, report, items),
    unit: unit(row, SERVER_SKILL_LEVELS),
    status: row.Status === undefined ? null : str(row, 'Status', '')
  }
}

/**
 * reference/src/map/skill.cpp:14704-14765, SkillDatabase::parseNode. A scalar applies to all thirteen levels; a list sets the
 * levels it names, and levels past the end of the list continue the list's pattern when its values rise or fall in
 * even steps, and otherwise repeat the last value.
 */
function perLevel(row: YamlRow, key: string, valueKey: string, maxLevel: number): number[] {
  const value = row[key]
  if (value === undefined || value === null) return new Array<number>(maxLevel).fill(0)
  if (!Array.isArray(value)) return new Array<number>(maxLevel).fill(num(row, key, 0))

  const values = new Array<number>(maxLevel).fill(0)
  let listed = 0
  for (const point of value as YamlRow[]) {
    const level = num(point, 'Level', 0)
    if (level < 1 || point[valueKey] === undefined) continue
    if (level > maxLevel) throw new ImportError(rowSource(point), null, `${key} level ${level} exceeds server storage ${maxLevel}`)
    values[level - 1] = num(point, valueKey, 0)
    listed = Math.max(listed, level)
  }
  if (listed === 0 || listed >= maxLevel) return values

  const at = (i: number): number => values[i] ?? 0
  for (let step = 1; step <= Math.floor(listed / 2); step++) {
    const diff = at(listed - 1) - at(listed - step - 1)
    let regular = true
    for (let j = listed - 1; j >= step; j--) {
      if (at(j) - at(j - step) !== diff) {
        regular = false
        break
      }
    }
    if (!regular) continue
    let [currentStep, currentDiff] = [step, diff]
    for (let i = listed; i < maxLevel; i++) {
      values[i] = at(i - currentStep) + currentDiff
      // A falling series stops at 1 instead of going to zero or below.
      if (at(i) < 1 && at(i - 1) >= 0) {
        values[i] = 1
        currentDiff = 0
        currentStep = 1
      }
    }
    return values
  }
  return values.fill(at(listed - 1), listed)
}

function perLevelText(row: YamlRow, key: string, valueKey: string, maxLevel: number, fallback: string): string[] {
  const value = row[key]
  if (value === undefined || value === null) return new Array<string>(maxLevel).fill(fallback)
  if (!Array.isArray(value)) return new Array<string>(maxLevel).fill(String(value))
  const values = new Array<string>(maxLevel).fill(fallback)
  // Unlike parseNode, Element lists are explicit assignments only (skill.cpp:14968-15022).
  for (const point of value as YamlRow[]) {
    const level = num(point, 'Level', 0)
    if (level < 1 || level > maxLevel) continue
    values[level - 1] = str(point, valueKey, fallback)
  }
  return values
}

function requirements(row: YamlRow, maxLevel: number, report: Report, items: NameIndex): SkillRequirements {
  const req = (row.Requires ?? {}) as YamlRow
  const levels = (key: string): number[] => perLevel(req, key, 'Amount', maxLevel)
  const itemId = (name: string): number | null => {
    const id = items.id(name)
    if (id === null) report.warn('skill-unknown-item', rowSource(row), entryName(row), name)
    return id
  }
  const typed = <T extends string>(key: string, allowed: readonly T[]): T[] | null => {
    const names = enabledKeys(req, key)
    if (names.length === 0 || names.includes('All')) return null
    return names.flatMap((name) => allowed.filter((a) => a.toLowerCase() === name.toLowerCase()))
  }

  return {
    hpCost: levels('HpCost'),
    spCost: levels('SpCost'),
    hpRateCost: levels('HpRateCost'),
    spRateCost: levels('SpRateCost'),
    maxHpTrigger: levels('MaxHpTrigger'),
    zenyCost: levels('ZenyCost'),
    spiritSphereCost: levels('SpiritSphereCost'),
    weapons: typed<WeaponType>('Weapon', WEAPON_TYPES),
    ammo: typed<AmmoType>('Ammo', AMMO_TYPES),
    ammoAmount: levels('AmmoAmount'),
    state: req.State === undefined ? null : str(req, 'State', ''),
    statuses: enabledKeys(req, 'Status'),
    items: list(req, 'ItemCost').flatMap((cost): SkillItemCost[] => {
      const id = itemId(str(cost, 'Item', ''))
      return id === null ? [] : [{ itemId: id, amount: num(cost, 'Amount', 0), level: cost.Level === undefined ? null : num(cost, 'Level', 0) }]
    }),
    equipment: enabledKeys(req, 'Equipment').flatMap((name) => itemId(name) ?? [])
  }
}

function unit(row: YamlRow, maxLevel: number): SkillUnit | null {
  const raw = row.Unit as YamlRow | undefined
  if (raw === undefined || raw === null) return null
  return {
    id: str(raw, 'Id', ''),
    layout: perLevel(raw, 'Layout', 'Size', maxLevel),
    range: perLevel(raw, 'Range', 'Size', maxLevel),
    intervalMs: num(raw, 'Interval', 0),
    target: str(raw, 'Target', 'All'),
    flags: enabledKeys(raw, 'Flag')
  }
}
