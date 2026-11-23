import type { Item, ItemGroup, ItemGroupAlgorithm, ItemGroupEntry } from '@ro-idle/game-data'
import type { NameIndex } from './names.ts'
import type { Reference } from './reference.ts'
import type { Report } from './report.ts'
import { bool, list, loadYamlDb, num, oneOf, rowSource, str, type YamlRow } from './yaml-db.ts'

const ITEM_GROUP_DB = 'db/item_group_db.yml'
const ALGORITHMS = ['Random', 'All', 'SharedPool'] as const satisfies readonly ItemGroupAlgorithm[]

type Sub = { algorithm: ItemGroupAlgorithm; entries: Map<number, ItemGroupEntry> }

/**
 * Reads `item_group_db.yml` as `ItemGroupDatabase::parseBodyNode` does (itemdb.cpp:3365): rows with the same group
 * name and sub-group number are merged by entry `Index`, `Clear` removes a sub-group or an entry, a sub-group with no
 * `Algorithm` is `SharedPool` (3438), an entry without `Rate` has rate 0 (3503-3515) and is skipped unless the
 * sub-group is `All` (3524-3527), an `All` entry's rate is forced to 0 (3519-3522), `Amount` is at least 1 (3541).
 *
 * An entry naming an item that is not in `items` is skipped and reported (`item-group-unknown-item`); the reference
 * does the same (3481-3484). Fields the roll does not need (Duration, Announced, Named, Bound, random options, refine
 * and grade ranges, Stacked) are not kept.
 */
export function importItemGroups(ref: Reference, report: Report, items: NameIndex): ItemGroup[] {
  const groups = new Map<string, Map<number, Sub>>()
  for (const row of loadYamlDb(ref, ITEM_GROUP_DB).rows) {
    const name = str(row, 'Group', '')
    if (name === '') continue
    let subs = groups.get(name)
    if (subs === undefined) groups.set(name, (subs = new Map()))
    for (const subRow of list(row, 'SubGroups')) readSubGroup(subRow, name, subs, report, items)
  }

  const result: ItemGroup[] = []
  for (const [name, subs] of groups) {
    const subGroups = [...subs.entries()]
      .sort(([a], [b]) => a - b)
      .map(([id, sub]) => ({ id, algorithm: sub.algorithm, entries: [...sub.entries.values()] }))
    result.push({ name, subGroups })
  }
  return result
}

function readSubGroup(row: YamlRow, group: string, subs: Map<number, Sub>, report: Report, items: NameIndex): void {
  if (row.Clear !== undefined && row.Clear !== null) {
    subs.delete(num(row, 'Clear', -1))
    return
  }
  if (row.SubGroup === undefined || row.List === undefined) return
  const id = num(row, 'SubGroup', 0)
  let sub = subs.get(id)
  if (sub === undefined) subs.set(id, (sub = { algorithm: 'SharedPool', entries: new Map() }))
  if (row.Algorithm !== undefined) sub.algorithm = oneOf(row, 'Algorithm', ALGORITHMS, 'SharedPool')

  for (const entryRow of list(row, 'List')) {
    const index = num(entryRow, 'Index', -1)
    if (bool(entryRow, 'Clear', false)) {
      sub.entries.delete(index)
      continue
    }
    const where = `${group} sub-group ${id}`
    const earlier = sub.entries.get(index)
    let itemId = earlier?.itemId ?? null
    if (entryRow.Item !== undefined) {
      const itemName = str(entryRow, 'Item', '')
      itemId = items.id(itemName)
      if (itemId === null) {
        report.warn('item-group-unknown-item', rowSource(entryRow), where, `${itemName} (index ${index}) is not an item; entry skipped`)
        sub.entries.delete(index)
        continue
      }
    }
    if (itemId === null) continue
    let rate = num(entryRow, 'Rate', earlier?.rate ?? 0)
    if (sub.algorithm === 'All') rate = 0
    else if (rate === 0) {
      report.warn('item-group-no-rate', rowSource(entryRow), where, `${str(entryRow, 'Item', String(itemId))} (index ${index}) has no rate; entry skipped`)
      sub.entries.delete(index)
      continue
    }
    const amount = Math.max(1, num(entryRow, 'Amount', earlier?.amount ?? 1))
    sub.entries.set(index, { itemId, rate, amount })
  }
}

const BONUS_KINDS = new Set(['itemHealPercent', 'extraGroupDrop'])

/**
 * Cross-checks the items against the groups: an `openGroup` naming a group that does not exist is reported
 * (`item-group-unknown-group`), and the scripts that mention an item group without opening one - the bonuses for
 * healing items of a group and for extra drops from a group - are listed (`item-group-script-not-opened`), because
 * the game does not apply them yet. Returns the ids of the box items (those with an `openGroup` effect).
 */
export function checkGroupScripts(items: readonly Item[], groups: readonly ItemGroup[], report: Report): number[] {
  const known = new Set(groups.map((g) => g.name))
  const boxes: number[] = []
  for (const item of items) {
    if (item.effects.some((e) => e.kind === 'openGroup')) boxes.push(item.id)
    for (const effect of item.effects) {
      if (effect.kind === 'openGroup' && !known.has(effect.group)) {
        report.warn('item-group-unknown-group', 'db/item_db.yml', item.id, `${item.aegisName} opens IG_${effect.group}, which has no group`)
      }
    }
    for (const effect of [...item.equipEffects, ...item.unequipEffects, ...item.effects]) {
      if (!BONUS_KINDS.has(effect.kind) || !('itemGroup' in effect) || typeof effect.itemGroup !== 'string') continue
      report.warn('item-group-script-not-opened', 'db/item_db.yml', item.id, `${item.aegisName}: ${effect.kind} ${effect.itemGroup}`)
    }
  }
  report.figure('itemGroupBoxItems', boxes.length)
  return boxes
}
