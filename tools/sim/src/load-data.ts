import { loadDataFile } from '@ro-idle/game-data/node'
import type { GameDataFile, GameDataFiles } from '@ro-idle/game-data'
import { createGameData } from '@ro-idle/game-core'
import type { GameData } from '@ro-idle/game-core'

/** Every generated data file; a new entry in `GameDataFiles` makes this list fail to compile until it is added. */
const FILES: Record<GameDataFile, true> = {
  'mobs.json': true, 'mob-skills.json': true, 'items.json': true, 'item-combos.json': true, 'refine.json': true, 'item-groups.json': true, 'arrow-crafting.json': true,
  'maps.json': true, 'warps.json': true, 'spawns.json': true, 'shops.json': true, 'jobs.json': true,
  'exp.json': true, 'statpoints.json': true, 'skills.json': true, 'skill-trees.json': true,
  'element-table.json': true, 'size-table.json': true, 'pets.json': true, 'homunculus.json': true,
  'mercenaries.json': true, 'statuses.json': true
}

let cached: GameData | undefined

/** The real generated game data, read from disk once. */
export function loadGameData(): GameData {
  if (cached === undefined) {
    const files: Record<string, unknown> = {}
    for (const name of Object.keys(FILES) as GameDataFile[]) files[name] = loadDataFile(name)
    cached = createGameData(files as GameDataFiles)
  }
  return cached
}
