import { existsSync } from 'node:fs'
import path from 'node:path'

/** The generated file packages/game-data/src/bundle.ts imports first; when it is missing the app cannot start. */
export const DATA_MARKER = path.join('packages', 'game-data', 'data', 'element-table.json')

/** True when the game data was never imported under `rootDir` (the repository root). */
export function needsDataImport(rootDir) {
  return !existsSync(path.join(rootDir, DATA_MARKER))
}
