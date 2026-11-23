import { toCombatant } from '../combat/combatant.ts'
import { monsterCombatant } from '../combat/monster.ts'
import type { GameData } from '../data/game-data.ts'
import { computeDerived } from '../derive/derived.ts'
import { withFullHpSp } from '../derive/hp-sp.ts'
import { dressed } from '../equipment/test-kit.ts'
import type { Gear } from '../equipment/test-kit.ts'
import type { Character, Combatant } from '../state/types.ts'

/** For tests only: freezes a value and everything inside it, so any attempt to change it throws. */
export function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value)
    for (const inner of Object.values(value)) deepFreeze(inner)
  }
  return value
}

/** For tests only: the id of an item by its internal name; fails the test when the data has none. */
export function itemId(data: GameData, aegisName: string): number {
  const found = data.itemByName(aegisName)
  if (found === undefined) throw new Error(`no item ${aegisName} in the test data`)
  return found.id
}

/** For tests only: a character of this job in this gear, at full HP and SP, as a fighter. */
export function playerOf(data: GameData, job: string, gear: Gear, changes: Partial<Character> = {}): Combatant {
  const { character, state } = dressed(job, gear, changes)
  const derived = computeDerived(character, state, data)
  return toCombatant(withFullHpSp(character, derived), derived)
}

/** For tests only: a monster from the data as a fighter. */
export function monsterOf(data: GameData, mobId: number, id = 'm1'): Combatant {
  const mob = data.mob(mobId)
  if (mob === undefined) throw new Error(`no monster ${mobId} in the test data`)
  return monsterCombatant(mob, id)
}

/** For tests only: the same data with no monster skill lines, for tests about plain blows (stage 5 Task 12). */
export function withoutMobSkills(data: GameData): GameData {
  return { ...data, mobSkills: () => [] }
}
