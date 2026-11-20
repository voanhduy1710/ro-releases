import { createNewGame, createRng } from '@ro-idle/game-core'

/** Seed of the throw-away game the first screen makes; fixed so the numbers on screen never change. */
export const SMOKE_SEED = 20261121

export interface SmokeSummary {
  appVersion: string
  saveVersion: number
  seed: number
  firstRandom: number
}

/** Proof that the rules library runs inside the app: a new game and the first number of its random source. */
export function smokeSummary(appVersion: string): SmokeSummary {
  const game = createNewGame(SMOKE_SEED)
  return {
    appVersion,
    saveVersion: game.version,
    seed: SMOKE_SEED,
    firstRandom: createRng(game.rngState).next()
  }
}
