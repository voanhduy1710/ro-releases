import type { GameData } from '../data/game-data.ts'
import { canWear } from '../equipment/wear.ts'
import { WORN_ORDER } from '../equipment/worn.ts'
import { jobChangeRows } from '../jobs/job-change.ts'
import type { Character, GameState, RuleError } from '../state/types.ts'
import { ruleError } from './rule-error.ts'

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

/**
 * The character in another job, as Ragnarok's `pc_jobchange` makes it: job level 1, job exp 0, skills and skill
 * points kept, and worn pieces the new job may not wear taken off (they stay in the storage). HP and SP are left
 * to the caller. Shared by stage 5's job changes (`jobs/job-change.ts`) and the debug level command.
 */
export function inNewJob(character: Character, job: string, state: GameState, data: GameData): Character {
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
