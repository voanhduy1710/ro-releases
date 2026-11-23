import type { GameData } from '../data/game-data.ts'
import { canWear } from '../equipment/wear.ts'
import { WORN_ORDER } from '../equipment/worn.ts'
import type { Character, GameState } from '../state/types.ts'

/**
 * Stage 3's stand-in job change is gone: job changes are the quests of `jobs/job-change.ts` (stage 5 Task 14), and
 * the old `changeJob` command is refused with `useStartJobChange`.
 */
export { jobChangeOptions } from '../jobs/job-change.ts'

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
