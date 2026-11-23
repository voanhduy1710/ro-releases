import { tuning } from '../tuning.ts'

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
 * Pure, idempotent stage-5 normalizer for `Character.jobChange` (no version bump; an absent field means null).
 * A waiting character is in no party (`jobChangeAwayDuringWait`): a save that still lists it in a party that is not
 * fighting (hand-edited, or written with the dial off) has it taken out, and a party left empty is dissolved; the
 * character gets a party of its own when the wait ends. A party in a fight is left alone. Malformed values are left
 * for the save validator; returns the very same object when nothing changes.
 */
export function normalizeJobChanges(value: unknown): unknown {
  if (!object(value) || !object(value.characters)) return value
  let characters: JsonObject | undefined
  let parties: JsonObject | undefined
  for (const [id, entry] of Object.entries(value.characters)) {
    if (!object(entry) || !object(entry.jobChange)) continue
    let next: JsonObject = entry
    const change = wholeTime(entry.jobChange)
    if (change !== entry.jobChange) next = { ...next, jobChange: change }
    const partyId = entry.partyId
    if (tuning.jobChangeAwayDuringWait && typeof partyId === 'string' && object(value.parties)) {
      const party = (parties ?? value.parties)[partyId]
      if (party === undefined) next = { ...next, partyId: null }
      else if (object(party) && party.encounter === null && Array.isArray(party.members)) {
        const members = party.members.filter((member) => member !== id)
        parties ??= { ...value.parties }
        if (members.length === 0) delete parties[partyId]
        else parties[partyId] = { ...party, members }
        next = { ...next, partyId: null }
      }
    }
    if (next !== entry) { characters ??= { ...value.characters }; characters[id] = next }
  }
  if (characters === undefined && parties === undefined) return value
  return { ...value, ...(characters === undefined ? {} : { characters }), ...(parties === undefined ? {} : { parties }) }
}
