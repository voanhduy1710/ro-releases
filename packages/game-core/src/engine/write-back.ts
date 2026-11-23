import { writeBackCompanion } from '../companions/combatant.ts'
import { isCompanionFighter } from '../companions/ids.ts'
import type { Encounter } from '../state/types.ts'
import { putCharacter, type Draft } from './draft.ts'

/**
 * Preserve live resources whenever a fight ends or is abandoned; leaving combat grants no healing. A companion's
 * HP and SP go back to its record (stage 6 Task 4).
 */
export function writeBackPlayers(draft: Draft, enc: Encounter): void {
  for (const fighter of enc.players) {
    if (isCompanionFighter(fighter)) {
      writeBackCompanion(draft, fighter)
      continue
    }
    const character = draft.state.characters[fighter.id]
    if (character === undefined) continue
    if (character.hp === fighter.hp && character.sp === fighter.sp && character.statuses === fighter.statuses) continue
    putCharacter(draft, { ...character, hp: fighter.hp, sp: fighter.sp, statuses: fighter.statuses })
  }
}
