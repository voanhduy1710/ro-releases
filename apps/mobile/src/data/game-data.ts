import { createGameData, type GameData } from '@ro-idle/game-core'
import { gameDataFiles } from '@ro-idle/game-data/bundle'

let cached: GameData | undefined

/** The rules' lookup tables, built from the bundled JSON on first use and kept for the life of the app. */
export function getGameData(): GameData {
  cached ??= createGameData(gameDataFiles)
  return cached
}
