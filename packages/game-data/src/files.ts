import type { Item, ItemCombo, RefineTable } from './types/item.ts'
import type { ItemGroup } from './types/item-group.ts'
import type { ExpTable, Job, SkillTree, StatPointTable } from './types/job.ts'
import type { Mob, MobSkillSet } from './types/mob.ts'
import type { Skill } from './types/skill.ts'
import type { Status } from './types/status.ts'
import type { ArrowRecipe, ElementTable, HomunculusData, Mercenary, Pet, SizeTable } from './types/tables.ts'
import type { GameMap, Shop, Spawn, Warp } from './types/world.ts'

/** Facts about one import run. */
export type Meta = {
  /** Commit of the rAthena checkout the data came from; null when it was not a git checkout. */
  referenceCommit: string | null
  /** ISO 8601 time of the import. */
  importedAt: string
  /** Number of entries in each data file that is a list. */
  counts: Record<string, number>
}

/** Every generated data file and the type of its content. The importer writes exactly these. */
export type GameDataFiles = {
  'mobs.json': Mob[]
  'mob-skills.json': MobSkillSet[]
  'items.json': Item[]
  'item-combos.json': ItemCombo[]
  'refine.json': RefineTable[]
  'item-groups.json': ItemGroup[]
  'arrow-crafting.json': ArrowRecipe[]
  'maps.json': GameMap[]
  'warps.json': Warp[]
  'spawns.json': Spawn[]
  'shops.json': Shop[]
  'jobs.json': Job[]
  'exp.json': ExpTable[]
  'statpoints.json': StatPointTable
  'skills.json': Skill[]
  'skill-trees.json': SkillTree[]
  'element-table.json': ElementTable
  'size-table.json': SizeTable
  'pets.json': Pet[]
  'homunculus.json': HomunculusData
  'mercenaries.json': Mercenary[]
  'statuses.json': Status[]
}

export type GameDataFile = keyof GameDataFiles
