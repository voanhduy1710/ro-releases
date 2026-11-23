type JsonObject = Record<string, unknown>
const object = (value: unknown): value is JsonObject => value !== null && typeof value === 'object' && !Array.isArray(value)

/** A finite `readyAtMs` as a whole game time from 0 (rounded up, so a change never ends early). */
function wholeTime(change: JsonObject): JsonObject {
  const ready = change.readyAtMs
  if (typeof ready !== 'number' || !Number.isFinite(ready)) return change
  const whole = Math.max(0, Math.ceil(ready))
  return whole === ready ? change : { ...change, readyAtMs: whole }
}

/**
 * Pure, idempotent stage-5 normalizer for `Character.jobChange` (no version bump; an absent field means null): a
 * finite `readyAtMs` becomes a whole game time from 0. Malformed values are left for the save validator. A waiting
 * character still listed in a party is taken out after validation, by `detachWaitingCharacters`
 * (engine/command-job.ts), which leaves a fight the way `startJobChange` does. Returns the very same object when
 * nothing changes.
 */
export function normalizeJobChanges(value: unknown): unknown {
  if (!object(value) || !object(value.characters)) return value
  let characters: JsonObject | undefined
  for (const [id, entry] of Object.entries(value.characters)) {
    if (!object(entry) || !object(entry.jobChange)) continue
    const change = wholeTime(entry.jobChange)
    if (change === entry.jobChange) continue
    characters ??= { ...value.characters }
    characters[id] = { ...entry, jobChange: change }
  }
  return characters === undefined ? value : { ...value, characters }
}
