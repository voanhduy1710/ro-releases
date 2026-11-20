import { parseDocument } from 'yaml'
import { ImportError, type Reference } from './reference.ts'

export type YamlRow = Record<string, unknown>

export type YamlDb = {
  /** `Header.Type` of the root file, for example `MOB_DB`. */
  type: string
  /** Body rows of the root file followed by those of every imported file, in rAthena's load order. */
  rows: YamlRow[]
  /** Every file that was read, in order. */
  files: string[]
}

type RawFile = {
  Header?: { Type?: string }
  Body?: unknown
  Footer?: { Imports?: { Path?: string; Mode?: string }[] }
}

/** Parsed databases per reference, so several importers can share one parse of a large file. */
const cache = new WeakMap<Reference, Map<string, YamlDb>>()

/** Reference file each row came from, for warnings. */
const sourceOf = new WeakMap<YamlRow, string>()

export function rowSource(row: YamlRow): string {
  return sourceOf.get(row) ?? 'unknown'
}

/**
 * Loads an rAthena YAML database the way the server does in Pre-Renewal mode: the file's own `Body`, then each
 * `Footer: Imports` entry in order. Imports marked `Mode: Renewal` are skipped. `db/import/` is the server owner's
 * override folder; the server creates it from `db/import-tmpl/` at install time, so when it does not exist the
 * template is read instead, and when neither exists the import is skipped.
 */
export function loadYamlDb(ref: Reference, relPath: string): YamlDb {
  let perRef = cache.get(ref)
  if (perRef === undefined) cache.set(ref, (perRef = new Map()))
  let db = perRef.get(relPath)
  if (db === undefined) {
    db = { type: '', rows: [], files: [] }
    loadInto(ref, relPath, db, true)
    perRef.set(relPath, db)
  }
  return db
}

function loadInto(ref: Reference, relPath: string, db: YamlDb, isRoot: boolean): void {
  if (db.files.includes(relPath)) throw new ImportError(relPath, null, 'imported twice (import loop)')
  const raw = parseFile(ref, relPath)
  db.files.push(relPath)
  if (isRoot) db.type = raw.Header?.Type ?? ''
  else if (raw.Header?.Type !== db.type) {
    throw new ImportError(relPath, null, `header type ${raw.Header?.Type ?? 'missing'} does not match ${db.type}`)
  }

  if (raw.Body !== undefined && raw.Body !== null) {
    if (!Array.isArray(raw.Body)) throw new ImportError(relPath, null, 'Body is not a list')
    for (const row of raw.Body as YamlRow[]) {
      if (row === null || typeof row !== 'object') throw new ImportError(relPath, null, 'Body entry is not a map')
      sourceOf.set(row, relPath)
      db.rows.push(row)
    }
  }

  for (const imp of raw.Footer?.Imports ?? []) {
    if (imp.Path === undefined) throw new ImportError(relPath, null, 'import without a Path')
    if (imp.Mode === 'Renewal') continue
    const path = resolveImport(ref, imp.Path)
    if (path !== null) loadInto(ref, path, db, false)
  }
}

function resolveImport(ref: Reference, path: string): string | null {
  if (ref.exists(path)) return path
  if (path.startsWith('db/import/')) {
    const template = path.replace('db/import/', 'db/import-tmpl/')
    return ref.exists(template) ? template : null
  }
  throw new ImportError(path, null, 'imported file does not exist')
}

function parseFile(ref: Reference, relPath: string): RawFile {
  if (!ref.exists(relPath)) throw new ImportError(relPath, null, 'file does not exist')
  const doc = parseDocument(ref.readText(relPath), { uniqueKeys: true })
  const error = doc.errors[0]
  if (error !== undefined) {
    const firstLine = error.message.split('\n')[0] ?? error.message
    throw new ImportError(relPath, error.linePos?.[0].line ?? null, `YAML error: ${firstLine}`)
  }
  const raw: unknown = doc.toJS()
  if (raw === null || typeof raw !== 'object' || !('Header' in raw)) {
    throw new ImportError(relPath, 1, 'not an rAthena database file (no Header)')
  }
  return raw as RawFile
}

// Field readers: rAthena omits fields that hold their default, so every read names the default.

export function num(row: YamlRow, key: string, fallback: number): number {
  const v = row[key]
  if (v === undefined || v === null) return fallback
  if (typeof v === 'number') return v
  throw new ImportError(rowSource(row), null, `${key} of entry ${String(row.Id ?? row.AegisName ?? '?')} is not a number`)
}

export function str(row: YamlRow, key: string, fallback: string): string {
  const v = row[key]
  if (v === undefined || v === null) return fallback
  return String(v)
}

export function bool(row: YamlRow, key: string, fallback: boolean): boolean {
  const v = row[key]
  return typeof v === 'boolean' ? v : fallback
}

export function list(row: YamlRow, key: string): YamlRow[] {
  const v = row[key]
  return Array.isArray(v) ? (v as YamlRow[]) : []
}

/** Keys of a `Name: true` map that are switched on. */
export function enabledKeys(row: YamlRow, key: string): string[] {
  const v = row[key]
  if (v === undefined || v === null || typeof v !== 'object') return []
  return Object.entries(v as Record<string, unknown>)
    .filter(([, on]) => on === true)
    .map(([name]) => name)
}

/**
 * rAthena lets a later row with the same key change an earlier one field by field (that is how the override folder
 * works). Returns one merged row per key, in first-seen order.
 */
export function mergeRows(rows: YamlRow[], keyField: string): YamlRow[] {
  const byKey = new Map<unknown, YamlRow>()
  for (const row of rows) {
    const key = row[keyField]
    if (key === undefined || key === null) {
      throw new ImportError(rowSource(row), null, `entry without ${keyField}`)
    }
    const earlier = byKey.get(key)
    if (earlier === undefined) byKey.set(key, row)
    else Object.assign(earlier, row)
  }
  return [...byKey.values()]
}

/** Reads a field that must be one of a fixed set of names. */
export function oneOf<T extends string>(row: YamlRow, key: string, allowed: readonly T[], fallback: T): T {
  const v = row[key]
  if (v === undefined || v === null) return fallback
  const found = allowed.find((a) => a.toLowerCase() === String(v).toLowerCase())
  if (found === undefined) {
    throw new ImportError(rowSource(row), null, `${key} "${String(v)}" of entry ${entryName(row)} is not one of ${allowed.join(', ')}`)
  }
  return found
}

export function entryName(row: YamlRow): string {
  return String(row.Id ?? row.AegisName ?? row.Name ?? row.Status ?? row.Job ?? '?')
}
