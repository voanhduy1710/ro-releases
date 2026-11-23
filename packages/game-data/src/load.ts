import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { GameDataFile, GameDataFiles, Meta } from './files.ts'

/** Where `pnpm data:import` writes the generated files. */
export const DATA_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../data')

function read<T>(file: string, dir: string): T {
  const path = join(dir, file)
  if (!existsSync(path)) throw new Error(`${path} does not exist. Run "pnpm data:import" first.`)
  return JSON.parse(readFileSync(path, 'utf8')) as T
}

/** Reads one generated data file, typed by its name. */
export function loadDataFile<F extends GameDataFile>(file: F, dir: string = DATA_DIR): GameDataFiles[F] {
  return read<GameDataFiles[F]>(file, dir)
}

export const loadMobs = (dir?: string) => loadDataFile('mobs.json', dir)
export const loadMobSkills = (dir?: string) => loadDataFile('mob-skills.json', dir)
export const loadItems = (dir?: string) => loadDataFile('items.json', dir)
export const loadItemCombos = (dir?: string) => loadDataFile('item-combos.json', dir)
export const loadRefine = (dir?: string) => loadDataFile('refine.json', dir)
export const loadItemGroups = (dir?: string) => loadDataFile('item-groups.json', dir)
export const loadArrowCrafting = (dir?: string) => loadDataFile('arrow-crafting.json', dir)
export const loadMaps = (dir?: string) => loadDataFile('maps.json', dir)
export const loadWarps = (dir?: string) => loadDataFile('warps.json', dir)
export const loadSpawns = (dir?: string) => loadDataFile('spawns.json', dir)
export const loadShops = (dir?: string) => loadDataFile('shops.json', dir)
export const loadJobs = (dir?: string) => loadDataFile('jobs.json', dir)
export const loadExpTables = (dir?: string) => loadDataFile('exp.json', dir)
export const loadStatPoints = (dir?: string) => loadDataFile('statpoints.json', dir)
export const loadSkills = (dir?: string) => loadDataFile('skills.json', dir)
export const loadSkillTrees = (dir?: string) => loadDataFile('skill-trees.json', dir)
export const loadElementTable = (dir?: string) => loadDataFile('element-table.json', dir)
export const loadSizeTable = (dir?: string) => loadDataFile('size-table.json', dir)
export const loadPets = (dir?: string) => loadDataFile('pets.json', dir)
export const loadHomunculus = (dir?: string) => loadDataFile('homunculus.json', dir)
export const loadMercenaries = (dir?: string) => loadDataFile('mercenaries.json', dir)
export const loadStatuses = (dir?: string) => loadDataFile('statuses.json', dir)
export const loadMeta = (dir: string = DATA_DIR): Meta => read<Meta>('meta.json', dir)
