import type { GameState } from '@ro-idle/game-core'

/** A few numbers shown in dialogs so the player can tell two saves apart. */
export type SaveSummary = { gameClockMs: number; characters: number; totalBaseLevels: number; zeny: number }

export function saveSummary(state: GameState): SaveSummary {
  const characters = Object.values(state.characters)
  return {
    gameClockMs: state.clockMs,
    characters: characters.length,
    totalBaseLevels: characters.reduce((sum, character) => sum + character.baseLevel, 0),
    zeny: state.account.zeny
  }
}
