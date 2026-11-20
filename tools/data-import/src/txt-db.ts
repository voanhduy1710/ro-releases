import { ImportError, type Reference } from './reference.ts'

export type TxtRow = {
  file: string
  /** 1-based line number in `file`. */
  line: number
  columns: string[]
}

/**
 * Reads one of rAthena's comma-separated text databases: `//` starts a comment, blank lines are skipped. Every row
 * must have between `minColumns` and `maxColumns` columns, otherwise the import stops with the file and line.
 */
export function readTxtFile(ref: Reference, relPath: string, minColumns: number, maxColumns: number): TxtRow[] {
  if (!ref.exists(relPath)) throw new ImportError(relPath, null, 'file does not exist')
  const rows: TxtRow[] = []
  const lines = ref.readText(relPath).split(/\r?\n/)
  lines.forEach((raw, index) => {
    const text = raw.replace(/\/\/.*$/, '').trim()
    if (text === '') return
    const columns = text.split(',').map((c) => c.trim())
    if (columns.length < minColumns || columns.length > maxColumns) {
      const expected = minColumns === maxColumns ? `${minColumns}` : `${minColumns} to ${maxColumns}`
      throw new ImportError(relPath, index + 1, `expected ${expected} columns, found ${columns.length}`)
    }
    rows.push({ file: relPath, line: index + 1, columns })
  })
  return rows
}

/**
 * Reads a Pre-Renewal text database plus the server owner's override file of the same name, in the server's order.
 * The override folder `db/import/` is optional; see `loadYamlDb` for how its template is treated.
 */
export function loadTxtDb(ref: Reference, fileName: string, minColumns: number, maxColumns: number): TxtRow[] {
  const rows = readTxtFile(ref, `db/pre-re/${fileName}`, minColumns, maxColumns)
  const override = [`db/import/${fileName}`, `db/import-tmpl/${fileName}`].find((p) => ref.exists(p))
  if (override !== undefined) rows.push(...readTxtFile(ref, override, minColumns, maxColumns))
  return rows
}
