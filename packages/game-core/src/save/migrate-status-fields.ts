type JsonObject = Record<string, unknown>
const object = (value: unknown): value is JsonObject => value !== null && typeof value === 'object' && !Array.isArray(value)

/** Copy only a changed child; malformed containers stay intact for the ordinary save validator. */
function child(value: unknown, key: string, visit: (value: unknown) => unknown): unknown {
  if (!object(value)) return value
  const next = visit(value[key])
  return next === value[key] ? value : { ...value, [key]: next }
}
function record(value: unknown, visit: (value: unknown) => unknown): unknown {
  if (!object(value)) return value
  let next: JsonObject | undefined
  for (const [key, item] of Object.entries(value)) {
    const changed = visit(item)
    if (changed !== item) { next ??= { ...value }; next[key] = changed }
  }
  return next ?? value
}
function list(value: unknown, visit: (value: unknown) => unknown): unknown {
  if (!Array.isArray(value)) return value
  const next = value.map(visit)
  return next.some((item, index) => item !== value[index]) ? next : value
}
function status(value: unknown): unknown {
  if (!object(value)) return value
  const missing = Object.keys(DEFAULTS).filter((key) => !Object.hasOwn(value,key))
  if (missing.length === 0) return value
  const next = { ...value }
  for (const key of missing) next[key] = key === 'vals' ? [] : DEFAULTS[key]
  return next
}
const DEFAULTS: JsonObject = {sourceId:null,vals:[],nextTickAtMs:null}
const fighter = (value: unknown): unknown => child(value,'statuses',(value)=>record(value,status))

/**
 * Pure, idempotent stage-5 normalizer. Does not change the written version or any present field.
 * Runs after current migrations on this parallel branch; integration reserves it for the v3 -> v4 step.
 */
export function migrateStatusFields(value: unknown): unknown {
  let next = child(value,'characters',(value)=>record(value,fighter))
  next = child(next,'parties',(value)=>record(value,(party)=>child(party,'encounter',(encounter)=>{
    let next = child(encounter,'players',(side)=>list(side,fighter))
    next = child(next,'monsters',(side)=>list(side,fighter))
    return next
  })))
  return next
}
