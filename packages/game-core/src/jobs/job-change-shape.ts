import { bossQueueFieldsProblem } from '../bosses/queue-types.ts'
import { roamFieldsProblem } from '../roam.ts'

/** The save's shape check for the character fields of stage 5 Task 14; each may be left out (read as null). */

/** The problem with a character's `jobChange`, `rebornFrom`, `jobGoal` and `copiedSkill`, as `path: what was expected`, or null. */
export function jobChangeFieldsProblem(character: Record<string, unknown>, path: string): string | null {
  const change = character.jobChange
  if (change !== undefined && change !== null) {
    if (typeof change !== 'object' || Array.isArray(change)) return `${path}.jobChange: expected an object or null`
    const { toJob, readyAtMs, partyId } = change as Record<string, unknown>
    if (typeof toJob !== 'string') return `${path}.jobChange.toJob: expected text`
    // A whole number, as the clock moves in whole milliseconds (a fraction would never be met exactly).
    if (!Number.isSafeInteger(readyAtMs) || (readyAtMs as number) < 0) return `${path}.jobChange.readyAtMs: expected a whole number of 0 or more`
    // Owner 2026-12-11: the party to go back to; left out when there is none.
    if (partyId !== undefined && typeof partyId !== 'string') return `${path}.jobChange.partyId: expected text`
    const snapshot = partySnapshotProblem((change as Record<string, unknown>).party, partyId, `${path}.jobChange.party`)
    if (snapshot !== null) return snapshot
  }
  const rebornFrom = character.rebornFrom
  if (rebornFrom !== undefined && rebornFrom !== null && typeof rebornFrom !== 'string') return `${path}.rebornFrom: expected text or null`
  const jobGoal = character.jobGoal
  if (jobGoal !== undefined && jobGoal !== null && typeof jobGoal !== 'string') return `${path}.jobGoal: expected text or null`
  const copied = character.copiedSkill
  if (copied !== undefined && copied !== null) {
    if (typeof copied !== 'object' || Array.isArray(copied)) return `${path}.copiedSkill: expected an object or null`
    const { skillId, level } = copied as Record<string, unknown>
    if (typeof skillId !== 'number' || !Number.isFinite(skillId)) return `${path}.copiedSkill.skillId: expected a number`
    if (typeof level !== 'number' || !Number.isFinite(level)) return `${path}.copiedSkill.level: expected a number`
  }
  return null
}

/**
 * Owner 2026-12-11 (fix round 1): `jobChange.party`, the settings of a solo party to make again. Left out, or an
 * object with the same `id` as `jobChange.partyId`, text name, town and location, a map or null, a Kafra switch, and
 * a roam and boss queue (each optional) shaped as on a party.
 */
function partySnapshotProblem(value: unknown, partyId: unknown, path: string): string | null {
  if (value === undefined) return null
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return `${path}: expected an object`
  const { id, name, targetMap, town, location, useKafra } = value as Record<string, unknown>
  if (typeof id !== 'string' || id !== partyId) return `${path}.id: expected the jobChange.partyId`
  if (typeof name !== 'string' || typeof town !== 'string' || typeof location !== 'string') return `${path}: expected text name, town and location`
  if (targetMap !== null && typeof targetMap !== 'string') return `${path}.targetMap: expected text or null`
  if (typeof useKafra !== 'boolean') return `${path}.useKafra: expected true or false`
  const asParty = { account: {}, parties: { [id]: value } }
  const automation = roamFieldsProblem(asParty) ?? bossQueueFieldsProblem(asParty)
  return automation === null ? null : `${path}: ${automation}`
}
