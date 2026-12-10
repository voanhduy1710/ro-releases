import type { Character, GameState } from '@ro-idle/game-core'

/** A character's unspent status and skill points. */
export function unspentPoints(character: Pick<Character, 'statPoints' | 'skillPoints'>): { status: number; skill: number } {
  return { status: character.statPoints, skill: character.skillPoints }
}

/** All unspent status and skill points over the account's characters (the Character tab's badge). */
export function accountUnspent(state: Pick<GameState, 'characters'>): number {
  let total = 0
  for (const character of Object.values(state.characters)) {
    const { status, skill } = unspentPoints(character)
    total += status + skill
  }
  return total
}
