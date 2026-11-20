import {
  STATS,
  WEAPON_TYPES,
  type ExpTable,
  type Job,
  type JobLevelBonus,
  type SkillTree,
  type SkillTreeEntry,
  type StatPointTable,
  type WeaponType
} from '@ro-idle/game-data'
import { findJob, firstJobOf, JOB_OUTLINES, jobKey, type JobOutline } from './job-list.ts'
import type { NameIndex } from './names.ts'
import { ImportError, type Reference } from './reference.ts'
import type { Report } from './report.ts'
import { bool, enabledKeys, list, loadYamlDb, num, rowSource, str, type YamlRow } from './yaml-db.ts'

const JOB_DB = 'db/job_stats.yml'
const SKILL_TREE_DB = 'db/skill_tree.yml'
const STATPOINT_DB = 'db/statpoint.yml'

// Default the server uses when a job never sets its weight (see the header of db/pre-re/job_stats.yml).
const DEFAULT_WEIGHT = 20000

export type JobImport = {
  jobs: Job[]
  expTables: ExpTable[]
}

/** Everything the reference says about one job, gathered from the rows that list it. */
type JobFacts = {
  rows: YamlRow[]
  attackDelay: Map<WeaponType, number>
}

/**
 * Jobs with their HP / SP tables, weight, attack speed and job-level bonuses, plus the exp tables.
 * The job database is spread over several files; each row applies to every job named in its `Jobs` map and a later
 * row overrides an earlier one field by field.
 */
export function importJobs(ref: Reference): JobImport {
  const facts = new Map<string, JobFacts>()
  for (const row of loadYamlDb(ref, JOB_DB).rows) {
    for (const name of enabledKeys(row, 'Jobs')) {
      const outline = findJob(name)
      if (outline === undefined) continue
      const entry: JobFacts = facts.get(outline.name) ?? { rows: [], attackDelay: new Map() }
      entry.rows.push(row)
      for (const [weapon, delay] of Object.entries((row.BaseASPD ?? {}) as Record<string, number>)) {
        const type = WEAPON_TYPES.find((w) => w.toLowerCase() === weapon.toLowerCase())
        if (type === undefined) throw new ImportError(rowSource(row), null, `job ${name} has unknown weapon type ${weapon}`)
        entry.attackDelay.set(type, delay)
      }
      facts.set(outline.name, entry)
    }
  }

  const jobs: Job[] = []
  const baseExp = new Map<string, number[]>()
  const jobExp = new Map<string, number[]>()
  for (const outline of JOB_OUTLINES) {
    const entry = facts.get(outline.name)
    if (entry === undefined) throw new ImportError(JOB_DB, null, `job ${outline.name} is not in the job database`)
    // The last row that sets a field wins.
    const field = (key: string): YamlRow | undefined => entry.rows.findLast((r) => r[key] !== undefined)
    const number = (key: string, fallback: number): number => num(field(key) ?? {}, key, fallback)
    const table = (key: string, valueKey: string, levels: number): number[] => {
      const values = new Array<number>(levels).fill(0)
      for (const point of list(field(key) ?? {}, key)) {
        const level = num(point, 'Level', 0)
        if (level >= 1 && level <= levels) values[level - 1] = num(point, valueKey, 0)
      }
      return values
    }

    const maxBaseLevel = number('MaxBaseLevel', 0)
    const maxJobLevel = number('MaxJobLevel', 0)
    if (maxBaseLevel <= 0 || maxJobLevel <= 0) throw new ImportError(JOB_DB, null, `job ${outline.name} has no level caps`)

    jobs.push({
      ...outline,
      displayName: outline.name.replace(/_/g, ' '),
      firstJob: firstJobOf(outline),
      maxBaseLevel,
      maxJobLevel,
      baseWeight: number('MaxWeight', DEFAULT_WEIGHT),
      baseHp: table('BaseHp', 'Hp', maxBaseLevel),
      baseSp: table('BaseSp', 'Sp', maxBaseLevel),
      baseAttackDelay: attackDelays(entry, outline),
      jobLevelBonuses: jobLevelBonuses(field('BonusStats'))
    })
    baseExp.set(outline.name, table('BaseExp', 'Exp', maxBaseLevel - 1))
    jobExp.set(outline.name, table('JobExp', 'Exp', maxJobLevel - 1))
  }
  return { jobs, expTables: [...expTables('base', baseExp), ...expTables('job', jobExp)] }
}

function attackDelays(entry: JobFacts, outline: JobOutline): Job['baseAttackDelay'] {
  const delays: Job['baseAttackDelay'] = {}
  for (const type of WEAPON_TYPES) {
    const delay = entry.attackDelay.get(type)
    if (delay !== undefined) delays[type] = delay
  }
  if (delays.Fist === undefined) throw new ImportError(JOB_DB, null, `job ${outline.name} has no bare-hand attack delay`)
  return delays
}

function jobLevelBonuses(row: YamlRow | undefined): JobLevelBonus[] {
  const bonuses: JobLevelBonus[] = []
  for (const step of list(row ?? {}, 'BonusStats')) {
    for (const stat of STATS) {
      const amount = num(step, stat.charAt(0).toUpperCase() + stat.slice(1), 0)
      if (amount !== 0) bonuses.push({ jobLevel: num(step, 'Level', 0), stat, amount })
    }
  }
  return bonuses.sort((a, b) => a.jobLevel - b.jobLevel)
}

/** Jobs with the same numbers share one table. */
function expTables(kind: ExpTable['kind'], perJob: Map<string, number[]>): ExpTable[] {
  const tables = new Map<string, ExpTable>()
  for (const [job, exp] of perJob) {
    const key = exp.join(',')
    const table = tables.get(key) ?? { kind, jobs: [], maxLevel: exp.length + 1, exp }
    table.jobs.push(job)
    tables.set(key, table)
  }
  return [...tables.values()]
}

/** Total stat points by base level, up to the highest base level any job reaches. */
export function importStatPoints(ref: Reference, maxBaseLevel: number): StatPointTable {
  const points = new Array<number>(maxBaseLevel).fill(0)
  for (const row of loadYamlDb(ref, STATPOINT_DB).rows) {
    const level = num(row, 'Level', 0)
    if (level >= 1 && level <= maxBaseLevel) points[level - 1] = num(row, 'Points', 0)
  }
  const missing = points.findIndex((p) => p === 0)
  if (missing !== -1) throw new ImportError(STATPOINT_DB, null, `no stat points for base level ${missing + 1}`)
  return { points }
}

/**
 * Skill trees with inheritance worked out: a job's tree is its own skills plus the skills of each job it
 * inherits from (only that job's own skills, and not the ones marked as not inheritable).
 */
export function importSkillTrees(ref: Reference, report: Report, skills: NameIndex): SkillTree[] {
  const rows = new Map<string, YamlRow>()
  for (const row of loadYamlDb(ref, SKILL_TREE_DB).rows) rows.set(jobKey(str(row, 'Job', '')), row)

  const entries = (jobName: string, inherited: boolean): SkillTreeEntry[] => {
    const row = rows.get(jobKey(jobName))
    if (row === undefined) return []
    const fromJob = findJob(jobName)?.name ?? jobName
    const result: SkillTreeEntry[] = []
    for (const node of list(row, 'Tree')) {
      if (inherited && bool(node, 'Exclude', false)) continue
      const skillId = skills.id(str(node, 'Name', ''))
      const maxLevel = num(node, 'MaxLevel', 0)
      if (skillId === null) {
        report.warn('skill-tree-unknown-skill', rowSource(row), jobName, str(node, 'Name', ''))
        continue
      }
      if (maxLevel <= 0) continue
      result.push({
        skillId,
        maxLevel,
        fromJob,
        minBaseLevel: num(node, 'BaseLevel', 0),
        minJobLevel: num(node, 'JobLevel', 0),
        requires: list(node, 'Requires').flatMap((req) => {
          const id = skills.id(str(req, 'Name', ''))
          const level = num(req, 'Level', 0)
          return id === null || level <= 0 ? [] : [{ skillId: id, level }]
        })
      })
    }
    return result
  }

  return JOB_OUTLINES.map((outline) => {
    const row = rows.get(jobKey(outline.name))
    if (row === undefined) throw new ImportError(SKILL_TREE_DB, null, `no skill tree for job ${outline.name}`)
    const own = entries(outline.name, false)
    const known = new Set(own.map((e) => e.skillId))
    const inherited = enabledKeys(row, 'Inherit')
      .flatMap((parent) => entries(parent, true))
      .filter((e) => !known.has(e.skillId))
    return { job: outline.name, skills: [...inherited, ...own] }
  })
}
