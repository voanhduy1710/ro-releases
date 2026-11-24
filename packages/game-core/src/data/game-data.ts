import type {
  ArrowRecipe,
  ExpTable,
  GameDataFiles,
  GameMap,
  Item,
  ItemCombo,
  ItemGroup,
  Job,
  Mob,
  MobSkill,
  RefineTable,
  Shop,
  Skill,
  SkillTree,
  Spawn,
  Status,
  Warp,
  StatPointTable,
  Element,
  Size,
  WeaponType
} from '@ro-idle/game-data'
import type { HomunculusData, Mercenary, Pet } from '@ro-idle/game-data'

/**
 * Read-only lookups over the generated game data. Built once by `createGameData`; every lookup of something
 * unknown gives `undefined` (single entries) or an empty list (lists), and nothing throws.
 */
export type GameData = {
  mob(id: number): Mob | undefined
  item(id: number): Item | undefined
  /** Item by its internal (Aegis) name, for example `Anubis_Card`. */
  itemByName(aegisName: string): Item | undefined
  skill(id: number): Skill | undefined
  /** Skill by its internal name, for example `SM_BASH`. */
  skillByName(aegisName: string): Skill | undefined
  job(name: string): Job | undefined
  skillTree(job: string): SkillTree | undefined
  /** Exp table of a job for base or job levels. */
  expTable(job: string, kind: ExpTable['kind']): ExpTable | undefined
  readonly statPoints: StatPointTable
  spawnsOn(map: string): readonly Spawn[]
  map(name: string): GameMap | undefined
  /** Every map, in the order of `maps.json`. */
  maps(): readonly GameMap[]
  warpsFrom(map: string): readonly Warp[]
  shopsOn(map: string): readonly Shop[]
  /** Every NPC shop, in the order of `shops.json`. */
  shops(): readonly Shop[]
  /** Damage in percent of an attack element against a defender element of the given level (1 to 4). */
  elementModifier(attackElement: Element, defenderElement: Element, defenderLevel: number): number | undefined
  /** Damage in percent of a weapon type against a monster size. */
  sizeModifier(weaponType: WeaponType, size: Size): number | undefined
  /** Item combos in which the item is one of the pieces. */
  combosFor(itemId: number): readonly ItemCombo[]
  mobSkills(mobId: number): readonly MobSkill[]
  status(name: string): Status | undefined
  readonly refine: readonly RefineTable[]
  /** Item group by its name without `IG_`, for example `BLUEBOX`. */
  itemGroup(name: string): ItemGroup | undefined
  /** Arrow crafting recipes (each source item makes one or more arrow types). */
  readonly arrowRecipes: readonly ArrowRecipe[]
  arrowRecipe(sourceItemId: number): ArrowRecipe | undefined
  /** Pet row of a monster (`pets.json`, stage 6 Task 4b); undefined for a monster that is no pet. */
  pet(mobId: number): Pet | undefined
  /** Homunculus kinds in the order of `homunculus.json` (the reference's class order) and their exp table. */
  readonly homunculus: HomunculusData
  mercenary(id: number): Mercenary | undefined
  /** Mercenary by its internal name, for example `MER_ARCHER03`. */
  mercenaryByName(aegisName: string): Mercenary | undefined
}

const NONE: readonly never[] = []

/** Groups entries under a key; the lookup for a key nobody uses is an empty list. */
function groupBy<T, K>(entries: readonly T[], key: (entry: T) => K): (k: K) => readonly T[] {
  const groups = new Map<K, T[]>()
  for (const entry of entries) {
    const k = key(entry)
    const group = groups.get(k)
    if (group === undefined) groups.set(k, [entry])
    else group.push(entry)
  }
  return (k) => groups.get(k) ?? NONE
}

function indexBy<T, K>(entries: readonly T[], key: (entry: T) => K): Map<K, T> {
  return new Map(entries.map((entry) => [key(entry), entry]))
}

/** Builds every index once from the parsed JSON of the generated data files. */
export function createGameData(files: GameDataFiles): GameData {
  const mobs = indexBy(files['mobs.json'], (m) => m.id)
  const items = indexBy(files['items.json'], (i) => i.id)
  const itemsByName = indexBy(files['items.json'], (i) => i.aegisName)
  const skills = indexBy(files['skills.json'], (s) => s.id)
  const skillsByName = indexBy(files['skills.json'], (s) => s.aegisName)
  const jobs = indexBy(files['jobs.json'], (j) => j.name)
  const skillTrees = indexBy(files['skill-trees.json'], (t) => t.job)
  const maps = indexBy(files['maps.json'], (m) => m.name)
  // skills.json uses names such as IncreaseAgi; status.yml spells the same entry Increaseagi.
  const statuses = indexBy(files['statuses.json'], (s) => s.name.toLowerCase())
  const skillSets = indexBy(files['mob-skills.json'], (s) => s.mobId)
  const itemGroups = indexBy(files['item-groups.json'], (g) => g.name)
  const arrowRecipes = indexBy(files['arrow-crafting.json'], (r) => r.sourceItemId)
  const pets = indexBy(files['pets.json'], (p) => p.mobId)
  const mercenaries = indexBy(files['mercenaries.json'], (m) => m.id)
  const mercenariesByName = indexBy(files['mercenaries.json'], (m) => m.aegisName)

  // One table is shared by several jobs, so index it under each job name.
  const expTables = new Map<string, ExpTable>()
  for (const table of files['exp.json']) for (const job of table.jobs) expTables.set(`${table.kind}:${job}`, table)

  const spawns = groupBy(files['spawns.json'], (s) => s.map)
  const warps = groupBy(files['warps.json'], (w) => w.fromMap)
  const shops = groupBy(files['shops.json'], (s) => s.map)

  const combosByItem = new Map<number, ItemCombo[]>()
  for (const combo of files['item-combos.json']) {
    for (const id of new Set(combo.sets.flat())) {
      const list = combosByItem.get(id)
      if (list === undefined) combosByItem.set(id, [combo])
      else list.push(combo)
    }
  }

  const elementTable = files['element-table.json']
  const sizeTable = files['size-table.json']

  return {
    mob: (id) => mobs.get(id),
    item: (id) => items.get(id),
    itemByName: (name) => itemsByName.get(name),
    skill: (id) => skills.get(id),
    skillByName: (name) => skillsByName.get(name),
    job: (name) => jobs.get(name),
    skillTree: (job) => skillTrees.get(job),
    expTable: (job, kind) => expTables.get(`${kind}:${job}`),
    statPoints: files['statpoints.json'],
    spawnsOn: spawns,
    map: (name) => maps.get(name),
    maps: () => files['maps.json'],
    warpsFrom: warps,
    shopsOn: shops,
    shops: () => files['shops.json'],
    elementModifier: (attack, defender, level) => elementTable.levels[level - 1]?.[attack]?.[defender],
    sizeModifier: (weapon, size) => sizeTable[weapon]?.[size],
    combosFor: (itemId) => combosByItem.get(itemId) ?? NONE,
    mobSkills: (mobId) => skillSets.get(mobId)?.skills ?? NONE,
    status: (name) => statuses.get(name.toLowerCase()),
    refine: files['refine.json'],
    itemGroup: (name) => itemGroups.get(name),
    arrowRecipes: files['arrow-crafting.json'],
    arrowRecipe: (id) => arrowRecipes.get(id),
    pet: (mobId) => pets.get(mobId),
    homunculus: files['homunculus.json'],
    mercenary: (id) => mercenaries.get(id),
    mercenaryByName: (name) => mercenariesByName.get(name)
  }
}
