import { beforeAll, describe, expect, it } from 'vitest'
import type { HomunculusData, Mercenary, Pet, Skill, SkillTree } from '@ro-idle/game-data'
import { importHomunculus, importMercenaries, importPets } from './companions.ts'
import { importJobs, importSkillTrees, importStatPoints, type JobImport } from './jobs.ts'
import { openReference } from './reference.ts'
import { Report } from './report.ts'
import { scriptContext } from './script-context.ts'
import { importSkills } from './skills.ts'
import { importElementTable, importSizeTable } from './tables.ts'

const ref = openReference()
const report = new Report()
let jobs: JobImport
let skills: Skill[]
let trees: SkillTree[]
let pets: Pet[]
let homunculus: HomunculusData
let mercenaries: Mercenary[]

beforeAll(() => {
  const ctx = scriptContext(ref)
  jobs = importJobs(ref)
  skills = importSkills(ref, report, ctx.items)
  trees = importSkillTrees(ref, report, ctx.skills)
  pets = importPets(ref, report, ctx)
  homunculus = importHomunculus(ref, report, ctx.items, ctx.skills)
  mercenaries = importMercenaries(ref, report, ctx.skills)
}, 120_000)

/** A number read straight from a reference file, to compare against without going through the importer. */
function fromFile(path: string, pattern: RegExp): number {
  const match = pattern.exec(ref.readText(path).replace(/\r/g, ''))
  if (match === null) throw new Error(`pattern not found in ${path}`)
  return Number(match[1])
}

describe('jobs', () => {
  const job = (name: string) => jobs.jobs.find((j) => j.name === name)
  const skillId = (aegisName: string): number => skills.find((s) => s.aegisName === aegisName)?.id ?? -1

  it('has the Swordman and Acolyte lines up to transcendent, each with a skill tree', () => {
    for (const name of ['Swordman', 'Knight', 'Lord_Knight', 'Crusader', 'Paladin', 'Monk', 'Champion']) {
      expect(job(name), name).toBeDefined()
      expect(trees.find((t) => t.job === name)?.skills.length, name).toBeGreaterThan(10)
    }
    expect(jobs.jobs).toHaveLength(46)
  })

  it('caps base level at 99 and job level by job kind', () => {
    expect(jobs.jobs.every((j) => j.maxBaseLevel === 99)).toBe(true)
    expect(job('Novice')?.maxJobLevel).toBe(10)
    expect(job('Swordman')?.maxJobLevel).toBe(50)
    expect(job('Knight')?.maxJobLevel).toBe(50)
    expect(job('Lord_Knight')?.maxJobLevel).toBe(70)
  })

  it('knows where each job sits on the ladder', () => {
    expect(job('Lord_Knight')).toMatchObject({
      id: 4008,
      tier: 'transcendent',
      stage: 'second',
      previousJob: 'Swordman_High',
      baseJob: 'Knight',
      firstJob: 'Swordman',
      equipJob: 'Knight'
    })
    expect(job('Champion')).toMatchObject({ baseJob: 'Monk', firstJob: 'Acolyte' })
    expect(job('Soul_Linker')).toMatchObject({ stage: 'expanded', firstJob: 'Taekwon' })
    expect(job('Super_Novice')?.firstJob).toBe('Novice')
  })

  it('reads HP and SP tables, weight, attack delays and job bonuses', () => {
    const swordman = job('Swordman')
    expect(swordman?.baseWeight).toBe(28000)
    expect(swordman?.baseHp).toHaveLength(99)
    expect(swordman?.baseHp[0]).toBe(fromFile('db/pre-re/job_basepoints.yml', /Swordman: true[\s\S]*?BaseHp:\n\s+- Level: 1\n\s+Hp: (\d+)/))
    expect(swordman?.baseHp.every((hp, i, all) => hp > 0 && (i === 0 || hp >= (all[i - 1] ?? 0)))).toBe(true)
    expect(swordman?.baseSp.every((sp) => sp > 0)).toBe(true)
    expect(swordman?.baseAttackDelay).toMatchObject({ Fist: 400, Dagger: 500, '1hSword': 550, '2hSword': 600 })
    expect(swordman?.baseAttackDelay.Bow).toBeUndefined()
    expect(swordman?.jobLevelBonuses[0]).toEqual({ jobLevel: 2, stat: 'str', amount: 1 })
    expect(swordman?.jobLevelBonuses.filter((b) => b.stat === 'str').reduce((sum, b) => sum + b.amount, 0)).toBe(7)
  })

  it('takes the exp for base level 98 to 99 of a normal job from the reference', () => {
    const expected = fromFile('db/pre-re/job_exp.yml', /Novice: true[\s\S]*?- Level: 98\n\s+Exp: (\d+)/)
    const table = jobs.expTables.find((t) => t.kind === 'base' && t.jobs.includes('Knight'))
    expect(table?.maxLevel).toBe(99)
    expect(table?.exp).toHaveLength(98)
    expect(table?.exp[97]).toBe(expected)
    expect(expected).toBe(99999998)

    const reborn = jobs.expTables.find((t) => t.kind === 'base' && t.jobs.includes('Lord_Knight'))
    expect(reborn?.exp[0]).toBeGreaterThan(table?.exp[0] ?? 0)
    // Every job has exactly one base and one job table.
    for (const j of jobs.jobs) {
      expect(jobs.expTables.filter((t) => t.kind === 'base' && t.jobs.includes(j.name)), j.name).toHaveLength(1)
      const jobTable = jobs.expTables.filter((t) => t.kind === 'job' && t.jobs.includes(j.name))
      expect(jobTable, j.name).toHaveLength(1)
      expect(jobTable[0]?.maxLevel, j.name).toBe(j.maxJobLevel)
    }
  })

  it('reads total stat points per base level', () => {
    const table = importStatPoints(ref, 99)
    expect(table.points).toHaveLength(99)
    expect(table.points[0]).toBe(48)
    expect(table.points[1]).toBe(51)
  })

  it('resolves inherited skills in the skill trees', () => {
    const knight = trees.find((t) => t.job === 'Knight')
    const bash = knight?.skills.find((s) => s.skillId === skillId('SM_BASH'))
    expect(bash).toMatchObject({ maxLevel: 10, fromJob: 'Swordman' })
    const bowlingBash = knight?.skills.find((s) => s.skillId === skillId('KN_BOWLINGBASH'))
    expect(bowlingBash?.fromJob).toBe('Knight')
    expect(bowlingBash?.requires.length).toBeGreaterThan(0)

    const lordKnight = trees.find((t) => t.job === 'Lord_Knight')
    expect(lordKnight?.skills.some((s) => s.skillId === skillId('LK_AURABLADE'))).toBe(true)
    expect(lordKnight?.skills.some((s) => s.skillId === skillId('KN_BOWLINGBASH'))).toBe(true)
    expect(report.ofKind('skill-tree-unknown-skill')).toEqual([])
  })
})

describe('skills', () => {
  it('imports every Pre-Renewal skill', () => {
    expect(skills).toHaveLength(1228)
    expect(new Set(skills.map((s) => s.id)).size).toBe(1228)
  })

  it('imports Bash', () => {
    const bash = skills.find((s) => s.aegisName === 'SM_BASH')
    expect(bash).toMatchObject({ id: 5, name: 'Bash', maxLevel: 10, type: 'Weapon', targetType: 'Attack', status: 'Stun' })
    expect(bash?.range).toEqual(new Array(13).fill(-1))
    expect(bash?.element).toEqual(new Array(13).fill('Weapon'))
    expect(bash?.requires.spCost).toHaveLength(13)
    expect(bash?.requires.spCost[0]).toBe(8)
    expect(bash?.requires.spCost[9]).toBe(15)
  })

  it('gives every per-level value thirteen server entries independently of the learnable cap', () => {
    const stormGust = skills.find((s) => s.aegisName === 'WZ_STORMGUST')
    expect(stormGust?.castTime).toEqual([6000, 7000, 8000, 9000, 10000, 11000, 12000, 13000, 14000, 15000,16000,17000,18000])
    expect(stormGust?.afterCastDelay).toEqual(new Array(13).fill(5000))
    expect(stormGust?.unit).toMatchObject({ intervalMs: 450, target: 'Enemy' })
    for (const skill of skills) {
      expect(skill.castTime, skill.aegisName).toHaveLength(13)
      expect(skill.element, skill.aegisName).toHaveLength(13)
      expect(skill.requires.spCost, skill.aegisName).toHaveLength(13)
    }
  })

  it('resolves item costs to item ids', () => {
    const warp = skills.find((s) => s.aegisName === 'AL_WARP')
    expect(warp?.requires.items).toEqual([{ itemId: 717, amount: 1, level: null }])
    expect(report.ofKind('skill-unknown-item')).toEqual([])
  })
})

describe('element and size tables', () => {
  it('holds 4 levels of 10 by 10 elements, matching the reference', () => {
    const table = importElementTable(ref)
    expect(table.levels).toHaveLength(4)
    for (const level of table.levels) {
      expect(Object.keys(level)).toHaveLength(10)
      for (const row of Object.values(level)) expect(Object.keys(row)).toHaveLength(10)
    }
    const fireOnUndead2 = fromFile('db/pre-re/attr_fix.yml', /- Level: 2\n[\s\S]*?\n    Fire:\n[\s\S]*?Undead: (-?\d+)/)
    expect(table.levels[1]?.Fire.Undead).toBe(fireOnUndead2)
    expect(table.levels[0]?.Neutral.Ghost).toBe(25)
    expect(table.levels[0]?.Water.Fire).toBe(150)
  })

  it('reads weapon size modifiers, with Pre-Renewal overrides applied', () => {
    const table = importSizeTable(ref)
    expect(table.Dagger).toEqual({ Small: 100, Medium: 75, Large: 50 })
    expect(table.Fist).toEqual({ Small: 100, Medium: 100, Large: 100 })
    expect(table.Knuckle).toMatchObject({ Medium: 75, Large: 50 })
  })
})

describe('pets, homunculus and mercenaries', () => {
  it('imports pets with their items and loyalty bonuses', () => {
    expect(pets.length).toBeGreaterThan(50)
    const poring = pets.find((p) => p.mobId === 1002)
    expect(poring).toMatchObject({ tameItemId: 619, eggItemId: 9001, captureRate: 2000, intimacyFed: 50, fullyTranslated: true })
    expect(poring?.effects).toHaveLength(2)
    expect(poring?.effects[0]?.when).toEqual({ kind: 'compare', left: { kind: 'petIntimacy' }, op: 'ge', right: 910 })
  })

  it('imports the homunculus kinds with growth and skills', () => {
    expect(homunculus.kinds.map((k) => k.class)).toContain('Lif')
    const lif = homunculus.kinds.find((k) => k.class === 'Lif')
    expect(lif?.stats.hp).toEqual({ base: 150, growthMin: 60, growthMax: 100, evolutionMin: 1, evolutionMax: 10 })
    expect(lif?.skills.length).toBeGreaterThanOrEqual(4)
    expect(homunculus.expTable.exp[0]).toBe(50)
  })

  it('imports mercenaries with their skills', () => {
    expect(mercenaries).toHaveLength(44)
    expect(mercenaries.every((m) => m.hp > 0 && m.id > 0)).toBe(true)
    expect(mercenaries.some((m) => m.skills.length > 0)).toBe(true)
    expect(report.ofKind('companion-unknown-skill')).toEqual([])
  })
})
