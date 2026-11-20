import type { Reference } from './reference.ts'
import { loadYamlDb, mergeRows } from './yaml-db.ts'

/** Looks up numeric ids by rAthena's internal names. rAthena matches these names without regard to case. */
export type NameIndex = {
  /** Id for an internal name, or for a number written as text; null when unknown. */
  id(nameOrId: string | number): number | null
  /** Internal name of an id; null when unknown. */
  name(id: number): string | null
}

export function buildNameIndex(entries: Iterable<{ id: number; aegisName: string }>): NameIndex {
  const byName = new Map<string, number>()
  const byId = new Map<number, string>()
  for (const e of entries) {
    byName.set(e.aegisName.toLowerCase(), e.id)
    byId.set(e.id, e.aegisName)
  }
  return {
    id: (nameOrId) => {
      if (typeof nameOrId === 'number') return byId.has(nameOrId) ? nameOrId : null
      const found = byName.get(nameOrId.toLowerCase())
      if (found !== undefined) return found
      return /^\d+$/.test(nameOrId) && byId.has(Number(nameOrId)) ? Number(nameOrId) : null
    },
    name: (id) => byId.get(id) ?? null
  }
}

/** Index over a YAML database whose rows carry `Id` and a name field (`AegisName` or, for skills, `Name`). */
export function nameIndexOf(ref: Reference, dbPath: string, nameField: string): NameIndex {
  const rows = mergeRows(loadYamlDb(ref, dbPath).rows, 'Id')
  return buildNameIndex(rows.map((r) => ({ id: Number(r.Id), aegisName: String(r[nameField]) })))
}

export const itemIndex = (ref: Reference): NameIndex => nameIndexOf(ref, 'db/item_db.yml', 'AegisName')
export const mobIndex = (ref: Reference): NameIndex => nameIndexOf(ref, 'db/mob_db.yml', 'AegisName')
export const skillIndex = (ref: Reference): NameIndex => nameIndexOf(ref, 'db/skill_db.yml', 'Name')
