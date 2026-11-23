import type { GameState } from '../state/types.ts'
import { CURRENT_SAVE_VERSION } from '../save/migrate.ts'
import { tuning } from '../tuning.ts'

/**
 * A new account: no characters, empty storage, no zeny, real game rates. `seed` starts the random source, so two
 * games made from the same seed and given the same commands and times play out identically.
 */
export function createNewGame(seed: number): GameState {
  return {
    version: CURRENT_SAVE_VERSION,
    clockMs: 0,
    rngState: seed >>> 0,
    nextIds: { character: 1, party: 1, piece: 1 },
    settings: { expRate: 100, dropRate: 100, debug: false },
    account: {
      zeny: 0,
      slots: tuning.startingSlots,
      storage: { stacks: {}, pieces: {} },
      unlockedArrows: [tuning.startingArrow],
      autoSellRules: [],
      pets: {},
      tameOrders: []
    },
    characters: {},
    parties: {},
    bosses: {}
  }
}
