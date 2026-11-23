/**
 * The save's shape check and migration for `GameState.bosses` (stage 6 Task 3). Both work on plain parsed JSON and
 * need no `GameData`: whether a key is a real boss spawn is the rules' business (an unknown key is ignored there).
 */

type Json = Record<string, unknown>

const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value)

/** `${map}:${mobId}`: a map name without `:`, a whole monster id without leading zeros. */
export function parseBossKey(key: string): { map: string; mobId: number } | null {
  const match = /^([^:]+):(0|[1-9][0-9]{0,8})$/.exec(key)
  if (match === null) return null
  return { map: match[1] as string, mobId: Number(match[2]) }
}

const wholeMsOrNull = (value: unknown): boolean => value === null || (Number.isSafeInteger(value) && (value as number) >= 0)

/** The first problem with the boss timers, as `path: what was expected`; null when there is none. */
export function bossTimersProblem(bosses: unknown, path = 'bosses'): string | null {
  if (!isObject(bosses)) return `${path}: expected an object`
  for (const [key, timer] of Object.entries(bosses)) {
    const at = `${path}.${key}`
    const parsed = parseBossKey(key)
    if (parsed === null) return `${at}: expected a key of the form map:mobId`
    if (!isObject(timer)) return `${at}: expected an object`
    if (timer.map !== parsed.map) return `${at}.map: expected "${parsed.map}", the map of its key`
    if (timer.mobId !== parsed.mobId) return `${at}.mobId: expected ${parsed.mobId}, the monster of its key`
    if (!wholeMsOrNull(timer.respawnAtMs)) return `${at}.respawnAtMs: expected a whole number of 0 or more, or null`
    if (!wholeMsOrNull(timer.lastKilledAtMs)) return `${at}.lastKilledAtMs: expected a whole number of 0 or more, or null`
    if (timer.lastMvp !== null && typeof timer.lastMvp !== 'string') return `${at}.lastMvp: expected text or null`
    if (typeof timer.watched !== 'boolean') return `${at}.watched: expected true or false`
  }
  return null
}

/**
 * Stage 6 Task 3, part of the step from version 2 to 3: `bosses` was always `{}` before (stage 1 to 5 never wrote a
 * timer), and stays so. An entry under a well-formed key (only a hand-edited save has one, in the old
 * `{ respawnAtMs }` placeholder shape) gains the fields it lacks, as an alive, unwatched boss that keeps whatever it
 * already says. Anything else (no `bosses` at all, a bad key) is left for the shape check to name.
 */
export function withBossTimers(old: Json): Json {
  if (!isObject(old.bosses)) return old
  const bosses: Json = {}
  for (const [key, timer] of Object.entries(old.bosses)) {
    const parsed = parseBossKey(key)
    bosses[key] =
      parsed !== null && isObject(timer)
        ? { map: parsed.map, mobId: parsed.mobId, respawnAtMs: null, lastKilledAtMs: null, lastMvp: null, watched: false, ...timer }
        : timer
  }
  return { ...old, bosses }
}

/**
 * The first problem with a party's `bossOrder` (stage 6 Task 3), as `path: what was expected`; null when there is
 * none. Left out or null is no hunt; otherwise a well-formed boss key, a map name or null, and true or false.
 */
export function bossOrderProblem(order: unknown, path: string): string | null {
  if (order === undefined || order === null) return null
  if (!isObject(order)) return `${path}: expected an object or null`
  if (typeof order.key !== 'string' || parseBossKey(order.key) === null) return `${path}.key: expected a key of the form map:mobId`
  if (order.thenMap !== null && typeof order.thenMap !== 'string') return `${path}.thenMap: expected text or null`
  if (typeof order.auto !== 'boolean') return `${path}.auto: expected true or false`
  return null
}
