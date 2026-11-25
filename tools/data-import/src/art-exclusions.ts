import {
  REMOVED_ITEMS,
  REMOVED_MONSTERS,
  REMOVED_PETS,
  type Effect,
  type GameDataFiles,
  type Item,
  type ItemGroup,
  type RemovedRow
} from '@ro-idle/game-data'
import { ImportError } from './reference.ts'
import type { Report } from './report.ts'

const FILE = 'art-exclusions'
/** NPC_SUMMONSLAVE: the one monster skill whose params name monsters. */
const NPC_SUMMONSLAVE = 196

/** The ids of the rows whose id and aegis name both match something the import made; the rest are reported. */
function matched(rows: readonly RemovedRow[], have: Map<number, string>, kind: string, report: Report): Set<number> {
  const ids = new Set<number>()
  for (const [id, name] of rows) {
    const found = have.get(id)
    if (found === undefined) report.warn(`${kind}-not-in-data`, FILE, id, `${name} is not in the imported data (already gone)`)
    else if (found.toLowerCase() !== name.toLowerCase()) report.warn(`${kind}-name-differs`, FILE, id, `list says ${name}, data says ${found}; kept`)
    else ids.add(id)
  }
  return ids
}

/** The effect rows that survive: those that name no removed monster and no removed item. */
function keepEffect(effect: Effect, mobs: Set<number>, items: Set<number>): boolean {
  const e = effect as Record<string, unknown>
  if (typeof e.mobId === 'number' && mobs.has(e.mobId)) return false
  if (typeof e.itemId === 'number' && items.has(e.itemId)) return false
  return true
}

/** The groups an item opens. */
function opensGroups(item: Item): string[] {
  return item.effects.flatMap((e) => ((e as { kind: string }).kind === 'openGroup' ? [String((e as unknown as { group: string }).group)] : []))
}

/**
 * Takes out the content the client has no art for (`REMOVED_*` in `@ro-idle/game-data`, owner decision 2026-11-25):
 * the listed monsters and items, then everything that only works with them: spawns, monster skills, drops, shop
 * lines, group entries, combos, arrow recipes, pets, and items that give a removed item or open a group that is now
 * empty. Runs on the finished data, so no importer needs to know about it. A reference to a removed id that is
 * still there afterwards stops the import (`ImportError`): the game would meet an id it has no data for.
 *
 * Mutates `data` and returns it.
 */
export function removeArtless(data: GameDataFiles, report: Report): GameDataFiles {
  const mobNames = new Map(data['mobs.json'].map((m) => [m.id, m.aegisName]))
  const itemNames = new Map(data['items.json'].map((i) => [i.id, i.aegisName]))
  const mobs = matched(REMOVED_MONSTERS, mobNames, 'removed-monster', report)
  const items = matched(REMOVED_ITEMS, itemNames, 'removed-item', report)
  const petMobs = new Set(REMOVED_PETS.map((row) => row[0]))
  const direct = items.size

  // Groups lose their removed entries; a group with nothing left is gone, and so is every item that opens it or
  // gives a removed item. Removing those can empty more groups only through `giveItem`, so loop until stable.
  const groups = data['item-groups.json']
  let droppedGroups = new Set<string>()
  const prune = (group: ItemGroup): void => {
    for (const sub of group.subGroups) sub.entries = sub.entries.filter((e) => !items.has(e.itemId))
    group.subGroups = group.subGroups.filter((sub) => sub.entries.length > 0)
  }
  groups.forEach(prune)
  for (let changed = true; changed; ) {
    changed = false
    droppedGroups = new Set(groups.filter((g) => g.subGroups.length === 0).map((g) => g.name))
    for (const item of data['items.json']) {
      if (items.has(item.id)) continue
      const gives = item.effects.some((e) => (e as { kind: string }).kind === 'giveItem' && items.has((e as { itemId: number }).itemId))
      if (gives || opensGroups(item).some((g) => droppedGroups.has(g))) {
        items.add(item.id)
        report.warn('removed-item-cascade', 'items.json', item.aegisName, 'gives a removed item or opens an empty group; removed with them')
        changed = true
      }
    }
    if (changed) groups.forEach(prune)
  }
  data['item-groups.json'] = groups.filter((g) => g.subGroups.length > 0)

  data['mobs.json'] = data['mobs.json'].filter((m) => !mobs.has(m.id))
  for (const mob of data['mobs.json']) {
    mob.drops = mob.drops.filter((d) => !items.has(d.itemId))
    mob.mvpDrops = mob.mvpDrops.filter((d) => !items.has(d.itemId))
  }
  data['mob-skills.json'] = data['mob-skills.json']
    .filter((set) => !mobs.has(set.mobId))
    .map((set) => ({
      ...set,
      skills: set.skills.flatMap((line) => {
        // A summon names the monsters it calls in `params`; it keeps the ones that are left, or goes when none is.
        if (line.skillId !== NPC_SUMMONSLAVE || !line.params.some((p) => typeof p === 'number' && mobs.has(p))) return [line]
        const left = line.params.filter((p) => !(typeof p === 'number' && mobs.has(p)))
        return left.length === 0 ? [] : [{ ...line, params: left }]
      })
    }))
  data['spawns.json'] = data['spawns.json'].filter((s) => !mobs.has(s.mobId))

  data['items.json'] = data['items.json']
    .filter((i) => !items.has(i.id))
    .map((i) => (i.effects.every((e) => keepEffect(e, mobs, items)) ? i : { ...i, effects: i.effects.filter((e) => keepEffect(e, mobs, items)) }))
  for (const shop of data['shops.json']) shop.items = shop.items.filter((line) => !items.has(line.itemId))
  data['item-combos.json'] = data['item-combos.json']
    .map((combo) => ({ ...combo, sets: combo.sets.filter((set) => !set.some((id) => items.has(id))) }))
    .filter((combo) => combo.sets.length > 0)
  data['arrow-crafting.json'] = data['arrow-crafting.json']
    .filter((r) => !items.has(r.sourceItemId))
    .map((r) => ({ ...r, makes: r.makes.filter((m) => !items.has(m.arrowItemId)) }))
    .filter((r) => r.makes.length > 0)
  data['pets.json'] = data['pets.json'].filter((pet) => {
    const needs = [pet.tameItemId, pet.eggItemId, pet.equipItemId, pet.foodItemId]
    const gone = petMobs.has(pet.mobId) || mobs.has(pet.mobId) || needs.some((id) => id !== null && items.has(id))
    if (gone) report.warn('removed-pet', 'pets.json', pet.mobId, 'a monster or an item of this pet has no art; the pet is removed')
    return !gone
  })

  report.figure('removedMonsters', mobs.size)
  report.figure('removedItems', items.size)
  report.figure('removedItemsByCascade', items.size - direct)
  assertNoDanglingReferences(data, mobs, items)
  return data
}

/** Keys whose number (or list of numbers) is a monster or item id. */
const MOB_KEY = /^(mobId|mobIds)$/
const ITEM_KEY = /^(itemId|itemIds|.*ItemId)$/

function assertNoDanglingReferences(data: GameDataFiles, mobs: Set<number>, items: Set<number>): void {
  const walk = (file: string, node: unknown, path: string): void => {
    if (Array.isArray(node)) return node.forEach((n) => walk(file, n, path))
    if (node === null || typeof node !== 'object') return
    for (const [key, value] of Object.entries(node)) {
      const values = Array.isArray(value) ? value.flat() : [value]
      const bad = (set: Set<number>): boolean => values.some((v) => typeof v === 'number' && set.has(v))
      if ((MOB_KEY.test(key) && bad(mobs)) || (ITEM_KEY.test(key) && bad(items))) {
        throw new ImportError(file, null, `${path}${key} still names a removed id (${JSON.stringify(value)}); add it to the removal in art-exclusions.ts`)
      }
      walk(file, value, `${path}${key}.`)
    }
  }
  for (const [file, content] of Object.entries(data)) walk(file, content, '')
}
