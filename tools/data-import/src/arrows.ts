import type { ArrowRecipe } from '@ro-idle/game-data'
import type { NameIndex } from './names.ts'
import type { Reference } from './reference.ts'
import type { Report } from './report.ts'
import { list, loadYamlDb, rowSource, str } from './yaml-db.ts'

const ARROW_DB = 'db/create_arrow_db.yml'

/** Most of one stacked item (`MAX_AMOUNT`, common/mmo.hpp:81). */
const MAX_AMOUNT = 30_000

/**
 * Reads `create_arrow_db.yml` as `SkillArrowDatabase::parseBodyNode` does (skill.cpp:15979-16036): one entry per
 * source item.
 * - A row whose source is not an item is skipped and reported (`arrow-unknown-item`, 15985-15990).
 * - A later row with the same source changes that entry in place (15994-16000); `Amount: 0` removes a product
 *   (16022-16026) and an amount above `MAX_AMOUNT` is skipped with a warning (16027-16030).
 * - A product that is not an item (16010-16015) or a missing or unparsable amount (16019-16020) stops the row: a
 *   new source is then never added (16035-16036), while an existing one keeps the lines read before the failure.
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
    const existing = bySource.get(sourceId)
    const makes = existing ?? new Map<number, number>()
    let failed = false
    for (const make of list(row, 'Make')) {
      const name = str(make, 'Item', '')
      const id = items.id(name)
      if (id === null) {
        report.warn('arrow-unknown-item', rowSource(make), sourceName, `${name} is not an item; rest of the row dropped`)
        failed = true
        break
      }
      const amount: unknown = make.Amount
      if (typeof amount !== 'number' || !Number.isInteger(amount) || amount < 0 || amount > 0xffff) {
        report.warn('arrow-bad-amount', rowSource(make), sourceName, `${name}: amount ${String(amount)} is not a whole number 0 to 65535; rest of the row dropped`)
        failed = true
        break
      }
      if (amount === 0) {
        if (!makes.delete(id)) report.warn('arrow-remove-missing', rowSource(make), sourceName, `${name} is not a product to remove`)
        continue
      }
      if (amount > MAX_AMOUNT) {
        report.warn('arrow-amount-too-large', rowSource(make), sourceName, `${name}: amount ${amount} exceeds ${MAX_AMOUNT}, skipped`)
        continue
      }
      makes.set(id, amount)
    }
    if (existing === undefined && !failed) bySource.set(sourceId, makes)
  }
  const result: ArrowRecipe[] = []
  for (const [sourceItemId, makes] of bySource) {
    if (makes.size === 0) continue
    result.push({ sourceItemId, makes: [...makes].map(([arrowItemId, amount]) => ({ arrowItemId, amount })) })
  }
  return result
}
