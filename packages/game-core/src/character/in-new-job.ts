import type { GameData } from '../data/game-data.ts'
import { canWear } from '../equipment/wear.ts'
import { WORN_ORDER } from '../equipment/worn.ts'
import type { Character, GameState } from '../state/types.ts'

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
