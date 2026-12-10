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
