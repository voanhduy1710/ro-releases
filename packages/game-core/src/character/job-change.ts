import type { GameData } from '../data/game-data.ts'
import { jobChangeRows } from '../jobs/job-change.ts'
import type { Character, GameState, RuleError } from '../state/types.ts'
import { ruleError } from './rule-error.ts'

export { inNewJob, stillWearable } from './in-new-job.ts'

/**
 * Job changes are started by the `startJobChange` command (jobs/job-change.ts) and paid for by the job change
 * quest. The instant stand-in of stage 3 is gone: `changeJob` is only refused, and `jobChangeOptions` reads the
 * job change table.
 */

/**
 * The jobs this character could start a change to from its current job: the rows of the table from its job
 * that match its gender and, for a transcendent job, the 2nd job it was reborn from. Items, zeny and levels are not
 * looked at (`jobChangeRows` says what is still missing). Empty while a change is waiting.
 */
export function jobChangeOptions(character: Character, data: GameData): string[] {
  const offers = jobChangeRows(character, data)
  const open = offers.filter((offer) => !offer.missing.some((line) => line.kind === 'gender' || line.kind === 'rebirthPath'))
  return open.map((offer) => offer.row.toJob)
}

/** The stand-in is retired: every `changeJob` is refused with `useStartJobChange`. */
export function changeJob(character: Character, job: string, _state: GameState, _data: GameData): RuleError {
  return ruleError('useStartJobChange', `${character.name} cannot change to ${String(job)} at once; start the job change quest instead.`)
}
