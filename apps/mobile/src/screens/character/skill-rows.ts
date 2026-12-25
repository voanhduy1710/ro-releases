import type { SkillTreeEntry } from '@ro-idle/game-data'
import { hasSkillHandler, isRuleError, learnSkill, missingSkill, requiredSkills, type Character, type GameData } from '@ro-idle/game-core'

/** One line of the Skills tab. */
export interface SkillRow {
  skillId: number
  aegisName: string
  name: string
  level: number
  maxLevel: number
  /** The + is on: the engine would take a point for it now. */
  canLearn: boolean
  /** Why it cannot be learned, in words; null when it can, when it is at its highest level, or when there is no need to say. */
  why: string | null
  /** The skill does nothing in this version, so it is dimmed and has no +. */
  notInVersion: boolean
  /** Greyed out: not learned and not learnable yet. */
  dimmed: boolean
  /** The job whose tier tab the skill is on. */
  fromJob: string
  passive: boolean
  /** Learned through a quest, not with points. */
  quest: boolean
  /** The skills it asks for, each green (met) or red. */
  needs: SkillNeed[]
}

export interface SkillNeed {
  skillId: number
  text: string
  met: boolean
  /** It is not in this version, so the tree does not ask for it. */
  notNeeded: boolean
}

/** The first thing the tree asks for that the character lacks, in words ("Needs Bash 5"); null when nothing is lacking. */
function missingText(entry: SkillTreeEntry, character: Character, data: GameData): string | null {
  const need = missingSkill(entry, character.skills)
  if (need !== undefined) return `Needs ${data.skill(need.skillId)?.name ?? 'another skill'} ${need.level}`
  if (character.baseLevel < entry.minBaseLevel) return `Needs base level ${entry.minBaseLevel}`
  if (character.jobLevel < entry.minJobLevel) return `Needs job level ${entry.minJobLevel}`
  return null
}

/** The refusals that need no explanation on every line, or that only repeat the points counter. */
const QUIET = new Set(['no-skill-points'])

/**
 * The character's job tree as rows. Whether a point may be spent is asked of the engine (`learnSkill`), so the
 * rows and the command can never disagree; the words for a missing prerequisite are made here from the tree.
 */
export function skillRows(character: Character, data: GameData): SkillRow[] {
  const tree = data.skillTree(character.job)
  if (tree === undefined) return []
  const rows: SkillRow[] = []
  for (const entry of tree.skills) {
    const skill = data.skill(entry.skillId)
    if (skill === undefined) continue
    const level = character.skills[entry.skillId] ?? 0
    const notInVersion = !hasSkillHandler(entry.skillId)
    const attempt = notInVersion || level >= entry.maxLevel ? null : learnSkill(character, entry.skillId, data)
    const refused = attempt !== null && isRuleError(attempt)
    const canLearn = attempt !== null && !refused
    let why: string | null = null
    if (notInVersion) why = 'Not in this version'
    else if (refused) why = missingText(entry, character, data) ?? (QUIET.has(attempt.kind) ? null : attempt.message)
    rows.push({
      skillId: entry.skillId,
      aegisName: skill.aegisName,
      name: skill.name,
      level,
      maxLevel: entry.maxLevel,
      canLearn,
      why,
      notInVersion,
      dimmed: notInVersion || (level === 0 && !canLearn),
      fromJob: entry.fromJob,
      passive: skill.targetType === 'Passive',
      quest: skill.flags.includes('IsQuest'),
      needs: requiredSkills(entry, character.skills).map(need => ({
        skillId: need.skillId,
        text: `${data.skill(need.skillId)?.name ?? 'Skill'} ${need.level}${need.fallsAway ? ': not in this version, not needed' : ''}`,
        met: need.met,
        notNeeded: need.fallsAway
      }))
    })
  }
  return rows
}
