import { monsterCombatant } from '../combat/monster.ts'
import type { GameData } from '../data/game-data.ts'
import type { Rng } from '../rng.ts'
import type { Combatant } from '../state/types.ts'
import { pickMonster } from '../world/crowding.ts'

/**
 * Monster ids of the next fight on a map: one monster, picked by how common it is there. An empty list means the
 * map has nothing to fight. Stage 4 Task 3 adds the monsters that join in.
 */
export function pickEncounter(map: string, rng: Rng, data: GameData): number[] {
  const mobId = pickMonster(data, map, rng)
  return mobId === undefined ? [] : [mobId]
}

/** The monsters as fighters, named `m1`, `m2` … in the order given. Ids the data does not know are left out. */
export function monsterFighters(mobIds: readonly number[], data: GameData): Combatant[] {
  const fighters: Combatant[] = []
  for (const mobId of mobIds) {
    const mob = data.mob(mobId)
    if (mob !== undefined) fighters.push(monsterCombatant(mob, `m${fighters.length + 1}`))
  }
  return fighters
}
