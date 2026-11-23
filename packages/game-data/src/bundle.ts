import type { GameDataFiles } from './files.ts'
import elementTable from '../data/element-table.json' with { type: 'json' }
import exp from '../data/exp.json' with { type: 'json' }
import homunculus from '../data/homunculus.json' with { type: 'json' }
import itemCombos from '../data/item-combos.json' with { type: 'json' }
import arrowCrafting from '../data/arrow-crafting.json' with { type: 'json' }
import itemGroups from '../data/item-groups.json' with { type: 'json' }
import items from '../data/items.json' with { type: 'json' }
import jobs from '../data/jobs.json' with { type: 'json' }
import maps from '../data/maps.json' with { type: 'json' }
import mercenaries from '../data/mercenaries.json' with { type: 'json' }
import mobSkills from '../data/mob-skills.json' with { type: 'json' }
import mobs from '../data/mobs.json' with { type: 'json' }
import pets from '../data/pets.json' with { type: 'json' }
import refine from '../data/refine.json' with { type: 'json' }
import shops from '../data/shops.json' with { type: 'json' }
import sizeTable from '../data/size-table.json' with { type: 'json' }
import skillTrees from '../data/skill-trees.json' with { type: 'json' }
import skills from '../data/skills.json' with { type: 'json' }
import spawns from '../data/spawns.json' with { type: 'json' }
import statpoints from '../data/statpoints.json' with { type: 'json' }
import statuses from '../data/statuses.json' with { type: 'json' }
import warps from '../data/warps.json' with { type: 'json' }

/**
 * Every generated data file, built from static JSON imports so Metro and the web build can bundle it (no `fs`).
 * Reached only as `@ro-idle/game-data/bundle`, never from the index: Node tools must not load the JSON by accident.
 * The importer writes exactly the shapes in `GameDataFiles`; the cast only hides the huge inferred JSON types.
 */
export const gameDataFiles = {
  'mobs.json': mobs,
  'mob-skills.json': mobSkills,
  'items.json': items,
  'item-combos.json': itemCombos,
  'refine.json': refine,
  'item-groups.json': itemGroups,
  'arrow-crafting.json': arrowCrafting,
  'maps.json': maps,
  'warps.json': warps,
  'spawns.json': spawns,
  'shops.json': shops,
  'jobs.json': jobs,
  'exp.json': exp,
  'statpoints.json': statpoints,
  'skills.json': skills,
  'skill-trees.json': skillTrees,
  'element-table.json': elementTable,
  'size-table.json': sizeTable,
  'pets.json': pets,
  'homunculus.json': homunculus,
  'mercenaries.json': mercenaries,
  'statuses.json': statuses
} as unknown as GameDataFiles
