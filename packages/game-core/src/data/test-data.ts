import type { GameDataFile, GameDataFiles } from '@ro-idle/game-data'
import { loadDataFile } from '@ro-idle/game-data/node'
import { createGameData, type GameData } from './game-data.ts'

/** Every generated data file; adding one to `GameDataFiles` makes this list fail to compile until it is added. */
const FILES: Record<GameDataFile, true> = {
  'mobs.json': true, 'mob-skills.json': true, 'items.json': true, 'item-combos.json': true, 'refine.json': true, 'item-groups.json': true, 'arrow-crafting.json': true,
  'maps.json': true, 'warps.json': true, 'spawns.json': true, 'shops.json': true, 'jobs.json': true,
  'exp.json': true, 'statpoints.json': true, 'skills.json': true, 'skill-trees.json': true,
  'element-table.json': true, 'size-table.json': true, 'pets.json': true, 'homunculus.json': true,
  'mercenaries.json': true, 'statuses.json': true
}

let cached: GameData | undefined

/**
 * For tests only: the real generated data, read from disk once and shared by every test file in the process.
 * This is the one place game-core touches the file system (through the game-data loaders).
 */
export function loadTestData(): GameData {
  if (cached === undefined) {
    const files: Record<string, unknown> = {}
    for (const name of Object.keys(FILES) as GameDataFile[]) files[name] = loadDataFile(name)
    cached = createGameData(files as GameDataFiles)
  }
  return cached
}
