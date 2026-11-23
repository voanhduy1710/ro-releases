import { PLAGIARISM_ID } from '../skills/plagiarism.ts'

type JsonObject = Record<string, unknown>
const object = (value: unknown): value is JsonObject => value !== null && typeof value === 'object' && !Array.isArray(value)

/** One character: the copy is capped at the Plagiarism level and forgotten without Plagiarism (pc.cpp:2406-2414). */
function character(value: unknown): unknown {
  if (!object(value) || !object(value.copiedSkill) || !object(value.skills)) return value
  const level = value.copiedSkill.level
  const cap = value.skills[PLAGIARISM_ID] ?? 0
  if (!Number.isSafeInteger(level) || typeof cap !== 'number' || !Number.isSafeInteger(cap)) return value
  if (cap <= 0) return { ...value, copiedSkill: null }
  if ((level as number) <= cap) return value
  return { ...value, copiedSkill: { ...value.copiedSkill, level: cap } }
}

/**
 * Pure, idempotent stage-5 normalizer for `Character.copiedSkill`. Leaves the written version and malformed values
 * alone (the save validator reports those); returns the very same object when nothing changes.
 */
export function normalizeCopiedSkills(value: unknown): unknown {
  if (!object(value) || !object(value.characters)) return value
  let next: JsonObject | undefined
  for (const [id, entry] of Object.entries(value.characters)) {
    const changed = character(entry)
    if (changed !== entry) { next ??= { ...value.characters }; next[id] = changed }
  }
  return next === undefined ? value : { ...value, characters: next }
}
