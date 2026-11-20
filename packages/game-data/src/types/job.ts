import type { Stat } from './common.ts'
import type { EquipJob, JobTier, WeaponType } from './item.ts'

/** Where a job sits on the job ladder. `expanded` covers Super Novice, Gunslinger, Ninja and the Taekwon line. */
export type JobStage = 'novice' | 'first' | 'second' | 'expanded'

export type JobLevelBonus = {
  /** Reaching this job level gives the bonus. */
  jobLevel: number
  stat: Stat
  amount: number
}

export type Job = {
  /** rAthena's job number (also the client's job sprite number). */
  id: number
  /** Key used everywhere else in the data: `Swordman`, `Lord_Knight`, `Assassin_Cross`. */
  name: string
  displayName: string
  stage: JobStage
  tier: Extract<JobTier, 'normal' | 'transcendent'>
  /** The job it is changed from; null for Novice and High Novice. */
  previousJob: string | null
  /** The same job without its transcendent form: Lord Knight to Knight. Itself for normal jobs. */
  baseJob: string
  /** The first-job line it belongs to: Lord Knight to Swordman. Novice-like jobs stay Novice. */
  firstJob: string
  /** The group that item job restrictions use. */
  equipJob: EquipJob
  maxBaseLevel: number
  maxJobLevel: number
  /** Carrying capacity before STR, in the same tenths as `Item.weight` (each point of STR adds 300). */
  baseWeight: number
  /** Base HP at each base level before VIT and bonuses; index 0 is level 1. */
  baseHp: number[]
  /** Base SP at each base level before INT and bonuses; index 0 is level 1. */
  baseSp: number[]
  /**
   * Base attack motion per weapon type: the milliseconds one swing takes before AGI and DEX. The time between two
   * attacks is twice that, so 500 is one attack every 1,000 ms, which the status window shows as ASPD 150
   * (ASPD = (2000 − motion) ÷ 10). Weapon types the job cannot use are missing.
   */
  baseAttackDelay: Partial<Record<WeaponType, number>>
  /** Stat bonuses gained through job levels, in job-level order. */
  jobLevelBonuses: JobLevelBonus[]
}

/** Experience needed per level for a set of jobs. */
export type ExpTable = {
  kind: 'base' | 'job'
  /** Jobs that use this table. */
  jobs: string[]
  maxLevel: number
  /** `exp[n - 1]` is the experience needed to go from level n to level n + 1; it has `maxLevel - 1` entries. */
  exp: number[]
}

/** Total stat points a character has had by each base level; index 0 is level 1 (48 points at level 1). */
export type StatPointTable = {
  points: number[]
}

export type SkillTreeEntry = {
  skillId: number
  maxLevel: number
  /** The job whose tree brings the skill in: a Knight has Bash `from` Swordman. */
  fromJob: string
  /** Base level needed to learn it; 0 for none. */
  minBaseLevel: number
  /** Job level needed to learn it; 0 for none. */
  minJobLevel: number
  requires: { skillId: number; level: number }[]
}

export type SkillTree = {
  job: string
  skills: SkillTreeEntry[]
}
