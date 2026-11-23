import type { ArrowRecipe } from '@ro-idle/game-data'
import type { NameIndex } from './names.ts'
import type { Reference } from './reference.ts'
import type { Report } from './report.ts'
import { list, loadYamlDb, num, rowSource, str } from './yaml-db.ts'

/** The reference has one file for both modes (no pre-re variant). */
const ARROW_DB = 'db/create_arrow_db.yml'

/**
 * Arrow Crafting's recipes: each source item and the arrows one of it makes (`skill_arrow_create`,
 * skill.cpp:13523-13566, makes every product of the source at once). Rows are merged by source the way
 * `SkillArrowDatabase::parseBodyNode` does (skill.cpp:15979-16036): a later row with the same source replaces the
 * amount of a product it names, and `Amount: 0` removes that product. A source left with nothing is dropped.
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
    let makes = recipes.get(sourceItemId)
    if (makes === undefined) recipes.set(sourceItemId, (makes = new Map()))
    for (const make of list(row, 'Make')) {
      const arrowName = str(make, 'Item', '')
      const arrowItemId = items.id(arrowName)
      if (arrowItemId === null) {
        report.warn('arrow-unknown-product', rowSource(row), sourceName, `${arrowName} not in the item database`)
        continue
      }
      const amount = num(make, 'Amount', 1)
      if (amount <= 0) makes.delete(arrowItemId)
      else makes.set(arrowItemId, amount)
    }
  }
  const out: ArrowRecipe[] = []
  for (const [sourceItemId, makes] of recipes) {
    if (makes.size === 0) continue
    out.push({ sourceItemId, makes: [...makes].map(([arrowItemId, amount]) => ({ arrowItemId, amount })) })
  }
  return out
}
