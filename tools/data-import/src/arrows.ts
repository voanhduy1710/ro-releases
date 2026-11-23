import type { ArrowRecipe } from '@ro-idle/game-data'
import type { NameIndex } from './names.ts'
import type { Reference } from './reference.ts'
import type { Report } from './report.ts'
import { list, loadYamlDb, num, rowSource, str } from './yaml-db.ts'

const ARROW_DB = 'db/create_arrow_db.yml'

/**
 * Reads `create_arrow_db.yml` as `ItemDatabase`'s arrow crafting loader does: one row per source item (a later row
 * with the same source replaces the earlier one's makes entry by entry), `Amount: 0` removes an entry. A source or
 * product that is not an item is skipped and reported (`arrow-unknown-item`).
 */
export function importArrowCrafting(ref: Reference, report: Report, items: NameIndex): ArrowRecipe[] {
  const bySource = new Map<number, Map<number, number>>()
  for (const row of loadYamlDb(ref, ARROW_DB).rows) {
    const sourceName = str(row, 'Source', '')
    const sourceId = items.id(sourceName)
    if (sourceId === null) {
      report.warn('arrow-unknown-item', rowSource(row), sourceName, 'source is not an item; row skipped')
      continue
    }
    let makes = bySource.get(sourceId)
    if (makes === undefined) bySource.set(sourceId, (makes = new Map()))
    for (const make of list(row, 'Make')) {
      const name = str(make, 'Item', '')
      const id = items.id(name)
      if (id === null) {
        report.warn('arrow-unknown-item', rowSource(make), sourceName, `${name} is not an item; entry skipped`)
        continue
      }
      const amount = num(make, 'Amount', 0)
      if (amount <= 0) makes.delete(id)
      else makes.set(id, amount)
    }
  }
  const result: ArrowRecipe[] = []
  for (const [sourceItemId, makes] of bySource) {
    if (makes.size === 0) continue
    result.push({ sourceItemId, makes: [...makes].map(([arrowItemId, amount]) => ({ arrowItemId, amount })) })
  }
  return result
}
