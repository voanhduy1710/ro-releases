import type { ArrowRecipe } from '@ro-idle/game-data'
import type { NameIndex } from './names.ts'
import type { Reference } from './reference.ts'
import type { Report } from './report.ts'
import { list, loadYamlDb, rowSource, str } from './yaml-db.ts'

/** The reference has one file for both modes (no pre-re variant). */
const ARROW_DB = 'db/create_arrow_db.yml'

/** Most of one stacked item (`MAX_AMOUNT`, common/mmo.hpp:81). */
const MAX_AMOUNT = 30_000

/**
 * Arrow Crafting's recipes: each source item and the arrows one of it makes (`skill_arrow_create`,
 * skill.cpp:13523-13566, makes every product of the source at once). Rows are read the way
 * `SkillArrowDatabase::parseBodyNode` does (skill.cpp:15979-16036):
 * - a row whose source is unknown is dropped (15985-15988);
 * - a later row with the same source changes that entry in place (15992-15999); `Amount: 0` removes a product
 *   (16022-16026) and an amount above `MAX_AMOUNT` is skipped with a warning (16027-16030);
 * - an unknown product (16010-16015) or a missing or unparsable amount (16019-16020) stops the row: a new source is
 *   then never added (16035-16036), while an existing one keeps the lines read before the failure.
 * A source left with nothing is dropped (`skill_arrow_create` refuses an empty entry, skill.cpp:13540).
 */
export function importArrowCrafting(ref: Reference, report: Report, items: NameIndex): ArrowRecipe[] {
  const recipes = new Map<number, Map<number, number>>()
  for (const row of loadYamlDb(ref, ARROW_DB).rows) {
    const sourceName = str(row, 'Source', '')
    const sourceItemId = items.id(sourceName)
    if (sourceItemId === null) {
      report.warn('arrow-unknown-source', rowSource(row), sourceName, 'source item not in the item database')
      continue
    }
    const existing = recipes.get(sourceItemId)
    const makes = existing ?? new Map<number, number>()
    let failed = false
    for (const make of list(row, 'Make')) {
      const arrowName = str(make, 'Item', '')
      const arrowItemId = items.id(arrowName)
      if (arrowItemId === null) {
        report.warn('arrow-unknown-product', rowSource(row), sourceName, `${arrowName} not in the item database; row dropped`)
        failed = true
        break
      }
      const amount = make.Amount
      if (typeof amount !== 'number' || !Number.isInteger(amount) || amount < 0 || amount > 0xffff) {
        report.warn('arrow-bad-amount', rowSource(row), sourceName, `${arrowName}: amount ${String(amount)} is not a whole number 0 to 65535; row dropped`)
        failed = true
        break
      }
      if (amount === 0) {
        if (!makes.delete(arrowItemId)) report.warn('arrow-remove-missing', rowSource(row), sourceName, `${arrowName} is not a product to remove`)
        continue
      }
      if (amount > MAX_AMOUNT) {
        report.warn('arrow-amount-too-large', rowSource(row), sourceName, `${arrowName}: amount ${amount} exceeds ${MAX_AMOUNT}, skipped`)
        continue
      }
      makes.set(arrowItemId, amount)
    }
    if (existing === undefined && !failed) recipes.set(sourceItemId, makes)
  }
  const out: ArrowRecipe[] = []
  for (const [sourceItemId, makes] of recipes) {
    if (makes.size === 0) continue
    out.push({ sourceItemId, makes: [...makes].map(([arrowItemId, amount]) => ({ arrowItemId, amount })) })
  }
  return out
}
