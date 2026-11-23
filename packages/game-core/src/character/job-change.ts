import type { GameData } from '../data/game-data.ts'
import { canWear } from '../equipment/wear.ts'
import { WORN_ORDER } from '../equipment/worn.ts'
import { SKILL } from '../skills/ids.ts'
import type { Character, GameState, RuleError } from '../state/types.ts'
import { ruleError } from './rule-error.ts'

/**
 * The stand-in job change of stage 3 (design 10): a Novice that is ready becomes a 1st job at once, without the
 * job quest. Stage 5 brings the real job changes; everything else is refused until then.
 */

/** Ragnarok's own conditions for leaving Novice: job level 10 and Basic Skill at level 9. */
const NOVICE_JOB_LEVEL = 10
const BASIC_SKILL_LEVEL = 9

/** The 1st jobs stage 3 has skills for. The expanded jobs that also follow Novice (Gunslinger, Ninja …) come in stage 5. */
const FIRST_JOBS: readonly string[] = ['Swordman', 'Mage', 'Archer', 'Acolyte', 'Merchant', 'Thief']

/**
 * The jobs this character may change to right now: for a ready Novice the six 1st jobs, for everyone else
 * none.
 */
export function jobChangeOptions(character: Character, data: GameData): string[] {
  if (character.job !== 'Novice' || character.jobLevel < NOVICE_JOB_LEVEL) return []
  if ((character.skills[SKILL.NV_BASIC] ?? 0) < BASIC_SKILL_LEVEL) return []
  return FIRST_JOBS.filter((name) => data.job(name)?.previousJob === 'Novice')
}

/**
 * The character in its new job: job level 1, job exp 0, skills and skill points kept as Ragnarok keeps them
 * (`pc_jobchange`), and worn pieces the new job may not wear taken off. Filling HP and SP is left to the caller,
 * which knows the new maximum. Refused with `notYet` for any change that is not on offer.
 */
export function changeJob(character: Character, job: string, state: GameState, data: GameData): Character | RuleError {
  if (!jobChangeOptions(character, data).includes(job)) {
    return ruleError('notYet', `${character.name} cannot become ${String(job)} yet.`)
  }
  const changed: Character = { ...character, job, jobLevel: 1, jobExp: 0 }
  return { ...changed, equipment: stillWearable(changed, state, data) }
}

/** What the character wears, without the pieces its job (just changed) may not wear; those stay in the storage. */
export function stillWearable(character: Character, state: GameState, data: GameData): Character['equipment'] {
  const equipment: Character['equipment'] = {}
  for (const slot of WORN_ORDER) {
    const pieceId = character.equipment[slot]
    const item = pieceId === undefined ? undefined : data.item(state.account.storage.pieces[pieceId]?.itemId ?? -1)
    if (pieceId !== undefined && item !== undefined && canWear(character, item, slot, state, data) === null) equipment[slot] = pieceId
  }
  return equipment
}
