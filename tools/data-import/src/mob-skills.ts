import type {
  MobSkill,
  MobSkillCondition,
  MobSkillSet,
  MobSkillState,
  MobSkillStatus,
  MobSkillTarget
} from '@ro-idle/game-data'
import type { NameIndex } from './names.ts'
import { ImportError, type Reference } from './reference.ts'
import type { Report } from './report.ts'
import { loadTxtDb, type TxtRow } from './txt-db.ts'

// Columns of mob_skill_db.txt:
// MobID, info, State, SkillID, SkillLv, Rate, CastTime, Delay, Cancelable, Target, Condition, ConditionValue,
// val1..val5, Emotion, Chat
const COLUMNS = 19

const STATES: Record<string, MobSkillState> = {
  any: 'any',
  idle: 'idle',
  walk: 'walk',
  loot: 'loot',
  dead: 'dead',
  attack: 'attack',
  angry: 'angry',
  chase: 'chase',
  follow: 'follow',
  anytarget: 'anyTarget'
}

const TARGETS: Record<string, MobSkillTarget> = {
  target: { kind: 'target' },
  self: { kind: 'self' },
  friend: { kind: 'friend' },
  master: { kind: 'master' },
  randomtarget: { kind: 'randomEnemy' },
  around1: { kind: 'area', around: 'self', radius: 1 },
  around2: { kind: 'area', around: 'self', radius: 2 },
  around3: { kind: 'area', around: 'self', radius: 3 },
  around4: { kind: 'area', around: 'self', radius: 4 },
  around: { kind: 'area', around: 'self', radius: 4 },
  around5: { kind: 'area', around: 'target', radius: 1 },
  around6: { kind: 'area', around: 'target', radius: 2 },
  around7: { kind: 'area', around: 'target', radius: 3 },
  around8: { kind: 'area', around: 'target', radius: 4 }
}

const STATUSES: Record<string, MobSkillStatus> = {
  anybad: 'anyBad',
  stone: 'stone',
  freeze: 'freeze',
  stun: 'stun',
  sleep: 'sleep',
  poison: 'poison',
  curse: 'curse',
  silence: 'silence',
  confusion: 'confusion',
  blind: 'blind',
  hiding: 'hiding',
  sight: 'sight'
}

/** Longest delay the server accepts, in milliseconds (MOB_MAX_DELAY: 24 days). */
const MAX_DELAY = 24 * 3600 * 1000 * 24

export function importMobSkills(ref: Reference, report: Report, mobs: NameIndex, skills: NameIndex): MobSkillSet[] {
  const sets = new Map<number, MobSkill[]>()
  for (const row of loadTxtDb(ref, 'mob_skill_db.txt', COLUMNS, COLUMNS)) {
    const mobId = Number(row.columns[0])
    // "mobId,clear" style rows drop everything read so far for that monster.
    if (row.columns[1] === 'clear') {
      sets.delete(mobId)
      continue
    }
    if (mobs.id(mobId) === null) {
      // Negative ids are "all bosses / all monsters" lines; the Pre-Renewal file has none.
      report.warn('mob-skill-unknown-mob', row.file, mobId, `line ${row.line}: ${row.columns.join(',')}`)
      continue
    }
    const skill = toSkill(row, report, skills)
    if (skill === null) continue
    const set = sets.get(mobId) ?? []
    set.push(skill)
    sets.set(mobId, set)
  }
  return [...sets].map(([mobId, skills]) => ({ mobId, skills }))
}

function toSkill(row: TxtRow, report: Report, skills: NameIndex): MobSkill | null {
  const c = row.columns
  const text = (i: number): string => c[i] ?? ''
  const int = (i: number): number => {
    const value = text(i) === '' ? 0 : Number(text(i))
    if (!Number.isInteger(value)) throw new ImportError(row.file, row.line, `column ${i + 1} "${text(i)}" is not a number`)
    return value
  }

  const state = STATES[text(2)]
  if (state === undefined) throw new ImportError(row.file, row.line, `unknown state "${text(2)}"`)
  const target = TARGETS[text(9)]
  if (target === undefined) throw new ImportError(row.file, row.line, `unknown target "${text(9)}"`)

  const skillId = skills.id(int(3))
  if (skillId === null) {
    report.warn('mob-skill-unknown-skill', row.file, int(0), `line ${row.line}: skill ${text(3)}`)
    return null
  }

  const params = [12, 13, 14, 15, 16].map(int)
  while (params.length > 0 && params[params.length - 1] === 0) params.pop()

  return {
    skillId,
    level: Math.max(1, int(4)),
    state,
    // The server treats a rate of 0 as 1 and caps it at 10,000.
    rate: Math.min(10000, Math.max(1, int(5))),
    castTime: int(6),
    delay: Math.min(MAX_DELAY, Math.max(0, int(7))),
    interruptible: text(8) === 'yes',
    target,
    condition: toCondition(row, int, skills),
    params
  }
}

function toCondition(row: TxtRow, int: (i: number) => number, skills: NameIndex): MobSkillCondition {
  const name = row.columns[10] ?? ''
  const value = (): number => int(11)
  const status = (): MobSkillStatus => {
    const found = STATUSES[row.columns[11] ?? '']
    if (found === undefined) {
      throw new ImportError(row.file, row.line, `unknown status "${row.columns[11] ?? ''}" in condition ${name}`)
    }
    return found
  }
  // 0 stands for "any skill".
  const skill = (): number | null => {
    if (value() === 0) return null
    const id = skills.id(value())
    if (id === null) throw new ImportError(row.file, row.line, `unknown skill ${value()} in condition ${name}`)
    return id
  }

  switch (name) {
    case 'always':
      return { kind: 'always' }
    case 'onspawn':
      return { kind: 'onSpawn' }
    case 'myhpltmaxrate':
      return { kind: 'hpBelow', percent: value() }
    case 'myhpinrate':
      return { kind: 'hpBetween', minPercent: value(), maxPercent: int(12) }
    case 'friendhpltmaxrate':
      return { kind: 'friendHpBelow', percent: value() }
    case 'friendhpinrate':
      return { kind: 'friendHpBetween', minPercent: value(), maxPercent: int(12) }
    case 'masterhpltmaxrate':
      return { kind: 'masterHpBelow', percent: value() }
    case 'mystatuson':
      return { kind: 'hasStatus', status: status() }
    case 'mystatusoff':
      return { kind: 'lacksStatus', status: status() }
    case 'friendstatuson':
      return { kind: 'friendHasStatus', status: status() }
    case 'friendstatusoff':
      return { kind: 'friendLacksStatus', status: status() }
    case 'attackpcgt':
      return { kind: 'attackersMoreThan', count: value() }
    case 'attackpcge':
      return { kind: 'attackersAtLeast', count: value() }
    case 'slavelt':
      return { kind: 'slavesFewerThan', count: value() }
    case 'slavele':
      return { kind: 'slavesAtMost', count: value() }
    case 'mobnearbygt':
      return { kind: 'mobsNearbyMoreThan', count: value() }
    case 'closedattacked':
      return { kind: 'meleeAttacked' }
    case 'longrangeattacked':
      return { kind: 'rangedAttacked' }
    case 'groundattacked':
      return { kind: 'groundAttacked' }
    case 'casttargeted':
      return { kind: 'castTargeted' }
    case 'rudeattacked':
      return { kind: 'rudeAttacked' }
    case 'masterattacked':
      return { kind: 'masterAttacked' }
    case 'skillused':
      return { kind: 'skillUsedOnIt', skillId: skill() }
    case 'afterskill':
      return { kind: 'afterOwnSkill', skillId: skill() }
    case 'damagedgt':
      return { kind: 'damagedMoreThan', damage: value() }
    case 'alchemist':
      return { kind: 'alchemist' }
    case 'trickcasting':
      return { kind: 'trickCasting' }
    default:
      throw new ImportError(row.file, row.line, `unknown condition "${name}"`)
  }
}
