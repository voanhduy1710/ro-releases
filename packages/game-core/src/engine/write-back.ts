import type { Encounter } from '../state/types.ts'
import { putCharacter, type Draft } from './draft.ts'

/** Preserve live resources whenever a fight ends or is abandoned; leaving combat grants no healing. */
export function writeBackPlayers(draft: Draft, enc: Encounter): void {
  for (const fighter of enc.players) {
    const character = draft.state.characters[fighter.id]
    if (character === undefined) continue
    if (character.hp === fighter.hp && character.sp === fighter.sp && character.statuses === fighter.statuses) continue
    putCharacter(draft, { ...character, hp: fighter.hp, sp: fighter.sp, statuses: fighter.statuses })
  }
}
