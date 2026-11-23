import type { Encounter } from '../state/types.ts'
import { putCharacter, type Draft } from './draft.ts'

const FIGHT_ONLY=new Set(['dancing','hiding','cloaking','chasewalk'])

/** Preserve live resources whenever a fight ends or is abandoned; leaving combat grants no healing. */
export function writeBackPlayers(draft: Draft, enc: Encounter): void {
  for (const fighter of enc.players) {
    const character = draft.state.characters[fighter.id]
    if (character === undefined) continue
    // These replace movement/ground actions only inside an encounter; they cannot suppress the next fight.
    const fightOnly=Object.keys(fighter.statuses).some(name=>FIGHT_ONLY.has(name.toLowerCase()))
    const statuses=fightOnly?Object.fromEntries(Object.entries(fighter.statuses).filter(([name])=>!FIGHT_ONLY.has(name.toLowerCase()))):fighter.statuses
    if (character.hp === fighter.hp && character.sp === fighter.sp && character.statuses === statuses) continue
    putCharacter(draft, { ...character, hp: fighter.hp, sp: fighter.sp, statuses })
  }
}
