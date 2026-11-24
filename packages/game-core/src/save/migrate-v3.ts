import { migrateStatusFields } from './migrate-status-fields.ts'
import { normalizeCopiedSkills } from './normalize-copied-skill.ts'

/**
 * A version 3 save (stage 4 and 6) made into a version 4 save (stage 5 skills). It works on plain parsed JSON and
 * copies what it changes; a part that is not shaped as expected is left alone for the shape check to name.
 *
 * - Every status on a character and on both sides of a saved fight gains the stage 5 fields it lacks
 *   (`sourceId: null`, `vals: []`, `nextTickAtMs: null`; `migrateStatusFields`).
 * - A Plagiarism copy is capped at the character's Plagiarism level and forgotten without the skill
 *   (`normalizeCopiedSkills`, pc.cpp:2406-2414).
 *
 * Every other stage 5 field (spirit spheres, zones, pending casts, monster skill clocks, ...) is optional, so a save
 * without it is already valid. Both steps are idempotent: a version 4 save run through them again is unchanged.
 */
export function fromVersion3(old: unknown): unknown {
  return normalizeCopiedSkills(migrateStatusFields(old))
}
