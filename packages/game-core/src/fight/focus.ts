import type { Combatant, Encounter } from '../state/types.ts'

/**
 * The monster the whole party attacks (design 6.2): the one that started the fight (the first of the fight's
 * monsters) until it dies, then the living monster with the lowest HP, the earlier in the fight's order on a tie
 * (builder's call, stage 4 plan Task 2). Area skills still hit every monster (`enemiesOf`, skills/pipeline.ts).
 */
export function focusFighter(enc: Encounter): Combatant | null {
  const first = enc.monsters[0]
  if (first !== undefined && first.hp > 0) return first
  let lowest: Combatant | null = null
  for (const monster of enc.monsters) {
    if (monster.hp > 0 && (lowest === null || monster.hp < lowest.hp)) lowest = monster
  }
  return lowest
}

/** Id of the monster the party attacks (`focusFighter`), or null when every monster is dead. */
export function focusTarget(enc: Encounter): string | null {
  return focusFighter(enc)?.id ?? null
}
