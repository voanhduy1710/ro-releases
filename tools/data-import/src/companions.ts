import {
  ELEMENTS,
  RACES,
  SIZES,
  STATS,
  type Homunculus,
  type HomunculusData,
  type HomunculusStatGrowth,
  type Mercenary,
  type Pet
} from '@ro-idle/game-data'
import { translateScript } from './item-script.ts'
import type { NameIndex } from './names.ts'
import { ImportError, type Reference } from './reference.ts'
import type { Report } from './report.ts'
import type { ScriptContext } from './script-values.ts'
import { bool, entryName, list, loadYamlDb, mergeRows, num, oneOf, rowSource, str, type YamlRow } from './yaml-db.ts'

const PET_DB = 'db/pet_db.yml'
const HOMUNCULUS_DB = 'db/homunculus_db.yml'
const HOMUNCULUS_EXP_DB = 'db/exp_homun.yml'
const MERCENARY_DB = 'db/mercenary_db.yml'

/** Looks up an optional item field; an unknown name is reported and read as "none". */
function optionalItem(row: YamlRow, key: string, report: Report, items: NameIndex): number | null {
  if (row[key] === undefined) return null
  const id = items.id(str(row, key, ''))
  if (id === null) report.warn('companion-unknown-item', rowSource(row), entryName(row), `${key}: ${str(row, key, '')}`)
  return id
}

export function importPets(ref: Reference, report: Report, ctx: ScriptContext): Pet[] {
  const pets: Pet[] = []
  for (const row of mergeRows(loadYamlDb(ref, PET_DB).rows, 'Mob')) {
    const mobName = str(row, 'Mob', '')
    const mobId = ctx.mobs.id(mobName)
    const eggItemId = optionalItem(row, 'EggItem', report, ctx.items)
    if (mobId === null || eggItemId === null) {
      report.warn('pet-unknown-monster-or-egg', rowSource(row), mobName, 'pet skipped')
      continue
    }
    const script = typeof row.Script === 'string' ? row.Script.trim() : null
    const translation = script === null ? { effects: [], untranslated: [], ignored: [] } : translateScript(script, ctx)
    for (const statement of translation.untranslated) report.warn('pet-script-untranslated', rowSource(row), mobName, statement)
    for (const { statement, reason } of translation.ignored) {
      report.warn('pet-script-no-effect', rowSource(row), mobName, `${statement} (${reason})`)
    }
    pets.push({
      mobId,
      tameItemId: optionalItem(row, 'TameItem', report, ctx.items),
      eggItemId,
      equipItemId: optionalItem(row, 'EquipItem', report, ctx.items),
      foodItemId: optionalItem(row, 'FoodItem', report, ctx.items),
      fullness: num(row, 'Fullness', 0),
      hungryDelaySeconds: num(row, 'HungryDelay', 60),
      hungerIncrease: num(row, 'HungerIncrease', 20),
      intimacyStart: num(row, 'IntimacyStart', 250),
      intimacyFed: num(row, 'IntimacyFed', 50),
      intimacyOverfed: num(row, 'IntimacyOverfed', -100),
      intimacyHungry: num(row, 'IntimacyHungry', -5),
      intimacyOwnerDie: num(row, 'IntimacyOwnerDie', -20),
      captureRate: num(row, 'CaptureRate', 0),
      script,
      effects: translation.effects,
      fullyTranslated: translation.untranslated.length === 0
    })
  }
  return pets
}

export function importHomunculus(ref: Reference, report: Report, items: NameIndex, skills: NameIndex): HomunculusData {
  const kinds = mergeRows(loadYamlDb(ref, HOMUNCULUS_DB).rows, 'Class').map((row): Homunculus => {
    const className = str(row, 'Class', '')
    const stat = (type: string): HomunculusStatGrowth => {
      const found = list(row, 'Status').find((s) => str(s, 'Type', '').toLowerCase() === type)
      if (found === undefined) throw new ImportError(rowSource(row), null, `homunculus ${className} has no ${type} status`)
      return {
        base: num(found, 'Base', 1),
        growthMin: num(found, 'GrowthMinimum', 0),
        growthMax: num(found, 'GrowthMaximum', 0),
        evolutionMin: num(found, 'EvolutionMinimum', 0),
        evolutionMax: num(found, 'EvolutionMaximum', 0)
      }
    }
    const skillId = (source: YamlRow): number | null => {
      const id = skills.id(str(source, 'Skill', ''))
      if (id === null) report.warn('companion-unknown-skill', rowSource(row), className, str(source, 'Skill', ''))
      return id
    }
    const foodName = str(row, 'Food', 'Pet_Food')
    const foodItemId = items.id(foodName)
    if (foodItemId === null) throw new ImportError(rowSource(row), null, `homunculus ${className} eats unknown item ${foodName}`)

    return {
      class: className,
      name: str(row, 'Name', className),
      evolutionClass: str(row, 'EvolutionClass', ''),
      foodItemId,
      hungryDelay: num(row, 'HungryDelay', 60000),
      race: oneOf(row, 'Race', RACES, 'Demihuman'),
      element: oneOf(row, 'Element', ELEMENTS, 'Neutral'),
      size: oneOf(row, 'Size', SIZES, 'Small'),
      evolutionSize: oneOf(row, 'EvolutionSize', SIZES, 'Medium'),
      attackDelay: num(row, 'AttackDelay', 700),
      stats: {
        hp: stat('hp'),
        sp: stat('sp'),
        ...(Object.fromEntries(STATS.map((s) => [s, stat(s)])) as Record<(typeof STATS)[number], HomunculusStatGrowth>)
      },
      skills: list(row, 'SkillTree').flatMap((node) => {
        const id = skillId(node)
        if (id === null || bool(node, 'Clear', false)) return []
        return [
          {
            skillId: id,
            maxLevel: num(node, 'MaxLevel', 0),
            minLevel: num(node, 'RequiredLevel', 0),
            minIntimacy: num(node, 'RequiredIntimacy', 0),
            needsEvolution: bool(node, 'RequireEvolution', false),
            requires: list(node, 'Required').flatMap((req) => {
              const required = skillId(req)
              return required === null ? [] : [{ skillId: required, level: num(req, 'Level', 0) }]
            })
          }
        ]
      })
    }
  })

  const exp: number[] = []
  for (const row of mergeRows(loadYamlDb(ref, HOMUNCULUS_EXP_DB).rows, 'Level')) exp[num(row, 'Level', 0) - 1] = num(row, 'Exp', 0)
  return { kinds, expTable: { exp: Array.from(exp, (value) => value ?? 0) } }
}

export function importMercenaries(ref: Reference, report: Report, skills: NameIndex): Mercenary[] {
  return mergeRows(loadYamlDb(ref, MERCENARY_DB).rows, 'Id').map((row): Mercenary => {
    return {
      id: num(row, 'Id', 0),
      aegisName: str(row, 'AegisName', ''),
      name: str(row, 'Name', ''),
      level: num(row, 'Level', 1),
      hp: num(row, 'Hp', 1),
      sp: num(row, 'Sp', 1),
      attackMin: num(row, 'Attack', 0),
      attackMax: num(row, 'Attack2', 0),
      defense: num(row, 'Defense', 0),
      magicDefense: num(row, 'MagicDefense', 0),
      stats: {
        str: num(row, 'Str', 1),
        agi: num(row, 'Agi', 1),
        vit: num(row, 'Vit', 1),
        int: num(row, 'Int', 1),
        dex: num(row, 'Dex', 1),
        luk: num(row, 'Luk', 1)
      },
      attackRange: num(row, 'AttackRange', 0),
      skillRange: num(row, 'SkillRange', 0),
      chaseRange: num(row, 'ChaseRange', 0),
      size: oneOf(row, 'Size', SIZES, 'Small'),
      race: oneOf(row, 'Race', RACES, 'Formless'),
      element: oneOf(row, 'Element', ELEMENTS, 'Neutral'),
      elementLevel: num(row, 'ElementLevel', 1),
      walkSpeed: num(row, 'WalkSpeed', 150),
      attackDelay: num(row, 'AttackDelay', 4000),
      attackMotion: num(row, 'AttackMotion', 2000),
      damageMotion: num(row, 'DamageMotion', 0),
      skills: list(row, 'Skills').flatMap((node) => {
        const id = skills.id(str(node, 'Name', ''))
        if (id === null) {
          report.warn('companion-unknown-skill', rowSource(row), str(row, 'AegisName', ''), str(node, 'Name', ''))
          return []
        }
        return [{ skillId: id, maxLevel: num(node, 'MaxLevel', 1) }]
      })
    }
  })
}
