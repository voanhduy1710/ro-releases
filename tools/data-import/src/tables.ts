import { ELEMENTS, SIZES, WEAPON_TYPES, type Element, type ElementTable, type Size, type SizeTable } from '@ro-idle/game-data'
import { ImportError, type Reference } from './reference.ts'
import { loadYamlDb, mergeRows, num, oneOf, rowSource, type YamlRow } from './yaml-db.ts'

const ELEMENT_DB = 'db/attr_fix.yml'
const SIZE_DB = 'db/size_fix.yml'
const ELEMENT_LEVELS = 4

/**
 * Element table: per defender element level, attack element, then defender element, in percent.
 * Every one of the 4 x 10 x 10 cells must be in the reference; a missing one stops the import.
 */
export function importElementTable(ref: Reference): ElementTable {
  const rows = mergeRows(loadYamlDb(ref, ELEMENT_DB).rows, 'Level')
  const levels: ElementTable['levels'] = []
  for (let level = 1; level <= ELEMENT_LEVELS; level++) {
    const row = rows.find((r) => r.Level === level)
    if (row === undefined) throw new ImportError(ELEMENT_DB, null, `element level ${level} is missing`)
    const table = {} as Record<Element, Record<Element, number>>
    for (const attack of ELEMENTS) {
      const line = row[attack] as YamlRow | undefined
      table[attack] = {} as Record<Element, number>
      for (const defend of ELEMENTS) {
        const value = line?.[defend]
        if (typeof value !== 'number') {
          throw new ImportError(rowSource(row), null, `no value for ${attack} attacking ${defend} level ${level}`)
        }
        table[attack][defend] = value
      }
    }
    levels.push(table)
  }
  return { levels }
}

/** Weapon damage against each size, in percent; a size the reference leaves out is 100. */
export function importSizeTable(ref: Reference): SizeTable {
  const table = {} as SizeTable
  for (const type of WEAPON_TYPES) table[type] = { Small: 100, Medium: 100, Large: 100 }
  for (const row of mergeRows(loadYamlDb(ref, SIZE_DB).rows, 'Weapon')) {
    // The table also lists Renewal-only weapon types; those are skipped.
    if (!WEAPON_TYPES.some((w) => w.toLowerCase() === String(row.Weapon).toLowerCase())) continue
    const type = oneOf(row, 'Weapon', WEAPON_TYPES, 'Fist')
    for (const size of SIZES) table[type][size as Size] = num(row, size, 100)
  }
  return table
}
