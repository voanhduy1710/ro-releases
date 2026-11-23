import type { Combatant, Encounter } from '../state/types.ts'

/**
 * The monster the whole party attacks (design 6.2): the one that started the fight (the first of the fight's
 * monsters) until it dies, then the living monster with the lowest HP, the earlier in the fight's order on a tie
 * (builder's call, stage 4 plan Task 2). A monster still on its way to the fight (`hasArrived`) is not
 * attacked yet. Area skills still hit every monster (`enemiesOf`, skills/pipeline.ts).
 */
export function focusFighter(enc: Encounter): Combatant | null {
  const atMs = enc.nowMs
  const first = enc.monsters[0]
  if (first !== undefined && first.hp > 0 && hasArrived(first, atMs)) return first
  let lowest: Combatant | null = null
  for (const monster of enc.monsters) {
    if (monster.hp > 0 && hasArrived(monster, atMs) && (lowest === null || monster.hp < lowest.hp)) lowest = monster
  }
  return lowest
}

/**
 * True when the fighter is in the fight at game time `atMs`: always, except for a monster that joined a fight
 * under way (stage 4 Task 3) and is still on its way (`Combatant.arrivesAtMs`).
 */
export function hasArrived(fighter: Combatant, atMs: number): boolean {
  return fighter.arrivesAtMs === undefined || fighter.arrivesAtMs <= atMs
}

/** Id of the monster the party attacks (`focusFighter`), or null when every monster is dead. */
export function focusTarget(enc: Encounter): string | null {
  return focusFighter(enc)?.id ?? null
}
