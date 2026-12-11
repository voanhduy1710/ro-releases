import { jobChangeRows, type GameData, type GameState, type Party } from '@ro-idle/game-core'
import { checklist } from '../character/job-change-view.ts'

/**
 * Phase 2 Task 2.2: the one next thing the Fight goal strip suggests for the party's leader (its first member).
 * Guidance only: a goal carries no reward. Pure; read off the state.
 */

/** Where tapping the goal goes. */
export type GoalTarget =
  | { tab: 'character'; sub: 'status' | 'skills' | 'equipment'; characterId: string }
  | { sheet: 'map' }
  | { tab: 'storage' }

export interface Goal {
  /** Stable id of the rule that chose it (`statPoints`, `skillPoints`, `jobLevel`, `basicSkill`, `handIn`, `chooseJob`, `baseLevel`). */
  key: string
  text: string
  /** "7 / 10" or "38%"; null when the goal has no measure. */
  progress: string | null
  target: GoalTarget
}

/** Basic Skill's id (NV_BASIC, skill 1) and the level a Novice needs to leave (F_CanChangeJob). */
const NV_BASIC = 1
const BASIC_SKILL_LEVEL = 9
/** A Novice's last job level. */
const NOVICE_JOB_LEVEL = 10

/**
 * The leader's goal, first that applies: unspent status points, unspent skill points, a Novice's job level 10, Basic
 * Skill 9, the chosen job's hand-in item, choosing a job, then the next base level. Null for an empty party, a
 * leader that cannot be read, or one at the highest base level with nothing else to do.
 */
export function goalOf(state: GameState, data: GameData, party: Party): Goal | null {
  const leaderId = party.members[0]
  const leader = leaderId === undefined ? undefined : state.characters[leaderId]
  if (leader === undefined) return null
  const character = (sub: 'status' | 'skills'): GoalTarget => ({ tab: 'character', sub, characterId: leader.id })

  if (leader.statPoints > 0) {
    return { key: 'statPoints', text: `Spend ${leader.statPoints} status ${leader.statPoints === 1 ? 'point' : 'points'}`, progress: null, target: character('status') }
  }
  if (leader.skillPoints > 0) {
    return { key: 'skillPoints', text: `Learn skills (${leader.skillPoints} ${leader.skillPoints === 1 ? 'point' : 'points'})`, progress: null, target: character('skills') }
  }
  const novice = data.job(leader.job)?.stage === 'novice'
  if (novice && leader.jobLevel < NOVICE_JOB_LEVEL) {
    return { key: 'jobLevel', text: `Reach job level ${NOVICE_JOB_LEVEL}`, progress: `${leader.jobLevel} / ${NOVICE_JOB_LEVEL}`, target: { sheet: 'map' } }
  }
  if (novice && (leader.skills[NV_BASIC] ?? 0) < BASIC_SKILL_LEVEL) {
    return { key: 'basicSkill', text: `Learn Basic Skill ${BASIC_SKILL_LEVEL}`, progress: null, target: character('skills') }
  }
  const jobGoal = leader.jobGoal ?? null
  if (jobGoal !== null) {
    const offer = jobChangeRows(leader, data, state).find((candidate) => candidate.row.toJob === jobGoal)
    const short = offer === undefined ? undefined : checklist(leader, offer, data, state).find((row) => row.itemId !== undefined && !row.ok)
    if (short !== undefined) {
      const have = Number(short.have)
      const need = Number(short.need)
      return { key: 'handIn', text: `Collect ${need - have} more ${short.label}`, progress: `${have} / ${need}`, target: { sheet: 'map' } }
    }
  }
  if (novice && jobGoal === null) {
    return { key: 'chooseJob', text: 'Choose a job in town', progress: null, target: character('status') }
  }
  const needed = data.expTable(leader.job, 'base')?.exp[leader.baseLevel - 1] ?? 0
  if (needed <= 0) return null
  const percent = Math.min(99, Math.floor((leader.baseExp / needed) * 100))
  return { key: 'baseLevel', text: `Reach base level ${leader.baseLevel + 1}`, progress: `${percent}%`, target: { sheet: 'map' } }
}

/**
 * `goalOf` for a store selector, which runs on every store write: the goal is worked out again only when what it reads
 * changes (the members, the leader, the account, and all characters only while the leader has a job goal, whose
 * hand-in items they may carry). Otherwise the same goal comes back after a few reference compares.
 */
export function createGoalCache(): (state: GameState, data: GameData, party: Party) => Goal | null {
  let keys: readonly unknown[] = []
  let goal: Goal | null = null
  return (state, data, party) => {
    const leader = state.characters[party.members[0] ?? '']
    const next = [data, party.members, leader, state.account, (leader?.jobGoal ?? null) === null ? null : state.characters]
    if (next.length === keys.length && next.every((key, at) => key === keys[at])) return goal
    keys = next
    goal = goalOf(state, data, party)
    return goal
  }
}
