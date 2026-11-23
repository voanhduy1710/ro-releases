import { buildPlanPreset, buildPlanPresetIds, type BuildPlan, type BuildPlanPresetId, type Character, type GameData } from '@ro-idle/game-core'

/**
 * Stage 4 Task 9, the pure half of the build plan editor: a plan's two lists as rows of text, and the list edits the
 * editor offers (move a step up or down, remove one). Every edit returns a new plan for `setBuildPlan`; the engine
 * decides what is spent.
 */

export type PlanList = 'stats' | 'skills'

export interface StepRow {
  key: string
  list: PlanList
  index: number
  /** "STR to 60", "Bash to 10". */
  text: string
  /** Already reached by the character. */
  done: boolean
}

const STAT_NAMES: Record<string, string> = { str: 'STR', agi: 'AGI', vit: 'VIT', int: 'INT', dex: 'DEX', luk: 'LUK' }

/** Both lists of `plan` as rows, with the steps the character has already reached marked done. */
export function stepRows(plan: BuildPlan, character: Character, data: GameData): StepRow[] {
  const rows: StepRow[] = []
  plan.stats.forEach((step, index) => {
    rows.push({
      key: `stats-${index}`,
      list: 'stats',
      index,
      text: `${STAT_NAMES[step.stat] ?? step.stat.toUpperCase()} to ${step.upTo}`,
      done: (character.stats[step.stat] ?? 0) >= step.upTo
    })
  })
  plan.skills.forEach((step, index) => {
    rows.push({
      key: `skills-${index}`,
      list: 'skills',
      index,
      text: `${data.skill(step.skillId)?.name ?? `Skill ${step.skillId}`} to ${step.upTo}`,
      done: (character.skills[step.skillId] ?? 0) >= step.upTo
    })
  })
  return rows
}

function copyPlan(plan: BuildPlan): BuildPlan {
  return { stats: plan.stats.map((step) => ({ ...step })), skills: plan.skills.map((step) => ({ ...step })) }
}

/** The plan with one step moved by `delta` places inside its own list; the same plan when it cannot move. */
export function moveStep(plan: BuildPlan, list: PlanList, index: number, delta: number): BuildPlan {
  const target = index + delta
  const length = plan[list].length
  if (index < 0 || index >= length || target < 0 || target >= length) return plan
  const next = copyPlan(plan)
  const steps = next[list] as { upTo: number }[]
  const [step] = steps.splice(index, 1)
  steps.splice(target, 0, step as { upTo: number })
  return next
}

/** The plan without one step. */
export function removeStep(plan: BuildPlan, list: PlanList, index: number): BuildPlan {
  if (index < 0 || index >= plan[list].length) return plan
  const next = copyPlan(plan)
  next[list].splice(index, 1)
  return next
}

/** The preset the plan is exactly equal to, or null for a plan of its own. */
export function presetOfPlan(plan: BuildPlan): BuildPlanPresetId | null {
  const text = JSON.stringify(plan)
  return buildPlanPresetIds.find((id) => JSON.stringify(buildPlanPreset(id)) === text) ?? null
}
