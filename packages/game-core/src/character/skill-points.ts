import type { Job, Skill, SkillTree, SkillTreeEntry } from '@ro-idle/game-data'
import type { Character, RuleError } from '../state/types.ts'
import type { GameData } from '../data/game-data.ts'
import { missingSkill } from './requirements.ts'
import { ruleError } from './rule-error.ts'

/**
 * Whether a learned skill counts as a spent skill point: reference pc_calc_skillpoint (pc.cpp:2518) leaves out quest
 * skills (`quest_skill_learn: no`) and wedding skills.
 */
export function countsAsSpent(skill: Skill | undefined): boolean {
  if (skill === undefined) return true
  if (skill.flags.includes('IsQuest')) return false
  return !skill.flags.includes('IsWedding') || skill.flags.includes('IsSpirit')
}

/** Jobs from Novice up to the character's own job, following `previousJob`. */
function jobChain(job: Job, data: GameData): Job[] {
  const chain: Job[] = [job]
  for (let at = job; at.previousJob !== null; ) {
    const previous = data.job(at.previousJob)
    if (previous === undefined) break
    chain.unshift(previous)
    at = previous
  }
  return chain
}

/**
 * The skill tree the character may learn from right now. With `player_skillup_limit: yes` (reference
 * conf/battle/player.conf:35) pc_calc_skilltree_normalize_job_sub (pc.cpp:2893) makes a character whose spent points
 * are fewer than each earlier job's points (job level maximum minus 1: 9 for Novice, 49 for a 1st job) use that
 * earlier job's tree. So a 1st job must finish Basic Skill's 9 points first, a 2nd job must also finish the 1st job.
 * Also says which earlier job's points are not all spent yet and how many are left.
 */
function effectiveTree(character: Character, job: Job, data: GameData): { tree: SkillTree | undefined; earlier: Job | null; left: number } {
  let spent = 0
  for (const [id, level] of Object.entries(character.skills)) {
    if (countsAsSpent(data.skill(Number(id)))) spent += level
  }
  const chain = jobChain(job, data)
  for (const earlier of chain.slice(0, -1)) {
    const needed = earlier.maxJobLevel - 1
    if (spent < needed) return { tree: data.skillTree(earlier.name), earlier, left: needed - spent }
    spent -= needed
  }
  return { tree: data.skillTree(job.name), earlier: null, left: 0 }
}

function missingRequirement(character: Character, entry: SkillTreeEntry): string | null {
  // pc_calc_skilltree (pc.cpp:2690-2720): prerequisite levels, then base level and job level.
  // A required skill that is not in this version falls away (character/requirements.ts).
  const need = missingSkill(entry, character.skills)
  if (need !== undefined) return `needs skill ${need.skillId} at level ${need.level}`
  if (character.baseLevel < entry.minBaseLevel) return `needs base level ${entry.minBaseLevel}`
  if (character.jobLevel < entry.minJobLevel) return `needs job level ${entry.minJobLevel}`
  return null
}

/**
 * Spends one skill point on one level of a skill (reference pc_skillup, pc.cpp:9129): the character needs a point,
 * the skill must be on the tree it may use now, below its maximum, with prerequisites and levels met.
 */
export function learnSkill(character: Character, skillId: number, data: GameData): Character | RuleError {
  const job = data.job(character.job)
  const skill = data.skill(skillId)
  if (job === undefined) return ruleError('unknown-job', `Unknown job ${character.job}`)
  if (skill === undefined) return ruleError('unknown-skill', `Unknown skill ${skillId}`)
  if (character.skillPoints <= 0) return ruleError('no-skill-points', 'No skill points left')

  const inUse = effectiveTree(character, job, data)
  const entry = inUse.tree?.skills.find((e) => e.skillId === skillId)
  if (entry === undefined) {
    // The skill is on the job's own tree, held back by player_skillup_limit (review L10): say which points come first.
    const own = inUse.earlier !== null && data.skillTree(job.name)?.skills.some((e) => e.skillId === skillId) === true
    if (own && inUse.earlier !== null) {
      const points = inUse.left === 1 ? '1 more point' : `${inUse.left} more points`
      return ruleError('not-on-tree', `${skill.name} opens once the ${inUse.earlier.displayName} skills are done: spend ${points} on them first`)
    }
    return ruleError('not-on-tree', `${skill.name} is not available to ${character.job} yet`)
  }

  const current = character.skills[skillId] ?? 0
  // pc_calc_skilltree (pc.cpp:2740): quest and wedding skills cannot be learned by normal means.
  if (current === 0 && (skill.flags.includes('IsQuest') || skill.flags.includes('IsWedding') || skill.flags.includes('IsSpirit'))) {
    return ruleError('not-learnable', `${skill.name} cannot be learned with skill points`)
  }
  if (current >= entry.maxLevel) return ruleError('skill-at-max', `${skill.name} is already at level ${entry.maxLevel}`)

  const missing = missingRequirement(character, entry)
  if (missing !== null) return ruleError('requirement', `${skill.name} ${missing}`)

  return {
    ...character,
    skills: { ...character.skills, [skillId]: current + 1 },
    skillPoints: character.skillPoints - 1
  }
}
