import { STATS } from '@ro-idle/game-data'
import type { Stat } from '@ro-idle/game-data'
import type { GameData } from '../data/game-data.ts'
import { hasSkillHandler } from '../skills/registry.ts'
import type { BuildPlan, Character } from '../state/types.ts'
import { tuning } from '../tuning.ts'
import { isRuleError } from './rule-error.ts'
import { learnSkill } from './skill-points.ts'
import { MAX_STAT, raiseStat } from './stat-points.ts'

/** What `spendByPlan` spent: points per stat raised and levels per skill learned (only entries above 0). */
export type PointsSpent = { stats: Partial<Record<Stat, number>>; skills: Record<number, number> }

/** Most skill level a plan step may ask for (no skill goes near it; it only keeps the number sane). */
export const MAX_PLAN_SKILL_LEVEL = 99

/**
 * Spends the points a character has waiting by its build plan, one point at a time: the first step whose target is
 * not reached and whose next point can be paid for (stat: enough stat points, below the maximum; skill: a point
 * and `learnSkill` accepts it, and the skill does something in this version) gets it. A step that cannot proceed
 * is skipped, not removed, except that a stat step blocked only by cost waits (see `tuning.buildPlanWaitsForCost`). Points with no usable step stay unspent. The input is never changed.
 */
export function spendByPlan(
  character: Character,
  data: GameData,
  options: { waitsForCost?: boolean } = {}
): { character: Character; spent: PointsSpent } {
  const waitsForCost = options.waitsForCost ?? tuning.buildPlanWaitsForCost
  // A plan from a damaged save may lack a list; a missing or non-array list counts as empty.
  const raw = character.buildPlan as Partial<BuildPlan> | undefined
  const plan: BuildPlan = {
    stats: Array.isArray(raw?.stats) ? raw.stats : [],
    skills: Array.isArray(raw?.skills) ? raw.skills : []
  }
  const spent: PointsSpent = { stats: {}, skills: {} }
  let current = character
  for (;;) {
    if (current.statPoints <= 0 && current.skillPoints <= 0) break
    const next = spendOnePoint(current, plan, data, waitsForCost)
    if (next === null) break
    current = next.character
    if (next.stat !== undefined) spent.stats[next.stat] = (spent.stats[next.stat] ?? 0) + 1
    else if (next.skillId !== undefined) spent.skills[next.skillId] = (spent.skills[next.skillId] ?? 0) + 1
  }
  return { character: current, spent }
}

/** True when nothing was spent. */
export function spentNothing(spent: PointsSpent): boolean {
  return Object.keys(spent.stats).length === 0 && Object.keys(spent.skills).length === 0
}

function spendOnePoint(
  character: Character,
  plan: BuildPlan,
  data: GameData,
  waitsForCost: boolean
): { character: Character; stat?: Stat; skillId?: number } | null {
  for (const step of plan.stats) {
    if (character.stats[step.stat] >= step.upTo) continue
    const raised = raiseStat(character, step.stat)
    if (!isRuleError(raised)) return { character: raised, stat: step.stat }
    // Only cost in the way: wait here and keep the points for this step, so they do not leak into a later stat
    // ("STR until 99, then DEX" must not feed DEX whenever STR is not yet affordable). Skill steps still run.
    if (waitsForCost && raised.kind === 'not-enough-points') break
  }
  for (const step of plan.skills) {
    if ((character.skills[step.skillId] ?? 0) >= step.upTo) continue
    if (!hasSkillHandler(step.skillId)) continue
    const learned = learnSkill(character, step.skillId, data)
    if (!isRuleError(learned)) return { character: learned, skillId: step.skillId }
  }
  return null
}

/**
 * The first thing wrong with the shape of a build plan (two lists of well-formed steps within the length caps), as
 * a sentence; null when there is none. Shared by the command and the save validator: a save cannot hold more than
 * the command allows.
 */
export function buildPlanProblem(plan: unknown): string | null {
  if (typeof plan !== 'object' || plan === null) return 'A build plan is an object with stats and skills.'
  const { stats, skills } = plan as { stats?: unknown; skills?: unknown }
  if (!Array.isArray(stats) || !Array.isArray(skills)) return 'A build plan has a list of stats and a list of skills.'
  if (stats.length > tuning.maxBuildPlanStatSteps) return `A build plan has at most ${tuning.maxBuildPlanStatSteps} stat steps.`
  if (skills.length > tuning.maxBuildPlanSkillSteps) return `A build plan has at most ${tuning.maxBuildPlanSkillSteps} skill steps.`
  for (const step of stats as unknown[]) {
    const s = step as { stat?: unknown; upTo?: unknown } | null
    if (typeof s !== 'object' || s === null || !STATS.includes(s.stat as Stat)) return 'A stat step names a stat that does not exist.'
    if (typeof s.upTo !== 'number' || !Number.isInteger(s.upTo) || s.upTo < 1 || s.upTo > MAX_STAT) {
      return `A stat target is a whole number from 1 to ${MAX_STAT}.`
    }
  }
  for (const step of skills as unknown[]) {
    const s = step as { skillId?: unknown; upTo?: unknown } | null
    if (typeof s !== 'object' || s === null || typeof s.skillId !== 'number' || !Number.isInteger(s.skillId) || s.skillId < 1) {
      return 'A skill step names a skill by its whole-number id, 1 or more.'
    }
    if (typeof s.upTo !== 'number' || !Number.isInteger(s.upTo) || s.upTo < 1 || s.upTo > MAX_PLAN_SKILL_LEVEL) {
      return `A skill target is a whole number from 1 to ${MAX_PLAN_SKILL_LEVEL}.`
    }
  }
  return null
}

/**
 * Checks the shape of a plan that came from outside. Returns the plan copied field by field, or the problem as a
 * sentence. A skill the job lacks, or one this version cannot use, is allowed: it is skipped when its turn comes.
 */
export function checkBuildPlan(plan: unknown): { plan: BuildPlan } | { problem: string } {
  const problem = buildPlanProblem(plan)
  if (problem !== null) return { problem }
  const { stats, skills } = plan as BuildPlan
  return {
    plan: {
      stats: stats.map((step) => ({ stat: step.stat, upTo: step.upTo })),
      skills: skills.map((step) => ({ skillId: step.skillId, upTo: step.upTo }))
    }
  }
}
