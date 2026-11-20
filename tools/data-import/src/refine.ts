import type { RefineCost, RefineStep, RefineTable } from '@ro-idle/game-data'
import type { NameIndex } from './names.ts'
import type { Reference } from './reference.ts'
import type { Report } from './report.ts'
import { list, loadYamlDb, num, rowSource, str } from './yaml-db.ts'

const REFINE_DB = 'db/refine.yml'

/** Shadow gear is Renewal-only equipment; its tables are skipped. */
const GROUPS = ['Armor', 'Weapon']

export function importRefine(ref: Reference, report: Report, items: NameIndex): RefineTable[] {
  const tables: RefineTable[] = []
  for (const group of loadYamlDb(ref, REFINE_DB).rows) {
    const name = str(group, 'Group', '')
    if (!GROUPS.includes(name)) continue
    for (const level of list(group, 'Levels')) {
      const steps: RefineStep[] = list(level, 'RefineLevels').map((step) => ({
        level: num(step, 'Level', 0),
        bonus: num(step, 'Bonus', 0),
        randomBonus: num(step, 'RandomBonus', 0),
        costs: list(step, 'Chances').flatMap((chance): RefineCost[] => {
          const material = str(chance, 'Material', '')
          const materialItemId = items.id(material)
          if (materialItemId === null) {
            report.warn('refine-unknown-material', rowSource(group), `${name} ${num(level, 'Level', 0)}`, material)
            return []
          }
          return [
            {
              type: str(chance, 'Type', 'Normal'),
              rate: num(chance, 'Rate', 0),
              price: num(chance, 'Price', 0),
              materialItemId,
              breakRate: num(chance, 'BreakingRate', 0),
              downgrade: num(chance, 'DowngradeAmount', 0)
            }
          ]
        })
      }))
      tables.push({ group: name, level: num(level, 'Level', 0), steps })
    }
  }
  return tables
}
