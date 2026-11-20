import { computeDerived, type Character, type GameData, type GameState } from '@ro-idle/game-core'

/** A character's largest HP and SP. */
export interface Maxima {
  maxHp: number
  maxSp: number
}

/** Worked out once per character object: the engine hands back the same object until the character changes. */
const known = new WeakMap<Character, Maxima>()

/** The largest HP and SP of a character with its gear and skills (they are not saved, so they are worked out here). */
export function maximaOf(character: Character, state: GameState, data: GameData): Maxima {
  const found = known.get(character)
  if (found !== undefined) return found
  const { maxHp, maxSp } = computeDerived(character, state, data)
  const made = { maxHp: Math.max(1, maxHp), maxSp: Math.max(1, maxSp) }
  known.set(character, made)
  return made
}
