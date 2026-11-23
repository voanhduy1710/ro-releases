import type { GameState } from '../state/types.ts'
import { migrate, migrations } from './migrate.ts'
import type { Migrations } from './migrate.ts'
import { packText, unpackText } from './pack.ts'
import { shapeProblem } from './validate.ts'
import { migrateStatusFields } from './migrate-status-fields.ts'
import { normalizeCopiedSkills } from './normalize-copied-skill.ts'
import { normalizeJobChanges } from './normalize-job-change.ts'
import { detachWaitingCharacters } from '../engine/command-job.ts'

/** Why a save text could not be read. */
export type SaveError = 'notBase64' | 'notGzip' | 'notJson' | 'newerVersion' | 'invalid'

export type ParseSaveResult = { state: GameState } | { error: SaveError; detail: string }

/**
 * The whole game as one line of text: JSON, gzipped, in base64. The same state object always gives the same
 * text. Keys are written in the order the state holds them and are not sorted: reading the text back gives
 * objects with the same key order, which the rules may walk, so a loaded game plays on exactly like the original.
 */
export function serializeSave(state: GameState): string {
  return packText(JSON.stringify(state))
}

/**
 * Reads a save text back: unpacks it, brings an older version up to date, and checks its shape. It never throws
 * and never returns a state that failed a step; `detail` says in a sentence what was wrong. White space in or
 * around the text is ignored. `table` is only passed by tests.
 */
export function parseSave(text: string, table: Migrations = migrations): ParseSaveResult {
  if (typeof text !== 'string') return { error: 'notBase64', detail: 'the save is not text' }
  const unpacked = unpackText(text)
  if ('error' in unpacked) return unpacked

  let raw: unknown
  try {
    raw = JSON.parse(unpacked.text)
  } catch (thrown) {
    return { error: 'notJson', detail: thrown instanceof Error ? thrown.message : String(thrown) }
  }

  const migrated = migrate(raw, table)
  if ('error' in migrated) return migrated
  // Temporary parallel-branch seam: integration will move this into the reserved v3 -> v4 migration.
  const normalized = normalizeJobChanges(normalizeCopiedSkills(migrateStatusFields(migrated.value)))
  const problem = shapeProblem(normalized)
  if (problem !== null) return { error: 'invalid', detail: problem }
  // A waiting character leaves its party (and any fight), as `startJobChange` makes it (plan Task 14).
  return { state: detachWaitingCharacters(normalized as GameState) }
}
