import { itemIndex, mobIndex, skillIndex } from './names.ts'
import type { Reference } from './reference.ts'
import type { ScriptContext } from './script-values.ts'
import { loadYamlDb } from './yaml-db.ts'

/** Builds the lookups item scripts need from the reference's own item, monster, skill and status databases. */
export function scriptContext(ref: Reference): ScriptContext {
  const statuses = new Map<string, string>()
  for (const row of loadYamlDb(ref, 'db/status.yml').rows) {
    const name = String(row.Status)
    statuses.set(name.toLowerCase(), name)
  }
  return {
    items: itemIndex(ref),
    mobs: mobIndex(ref),
    skills: skillIndex(ref),
    status: (name) => statuses.get(name.toLowerCase()) ?? null
  }
}
