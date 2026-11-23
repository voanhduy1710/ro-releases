import type { Spawn } from '@ro-idle/game-data'
import type { GameData } from '../data/game-data.ts'
import type { Draft } from '../engine/draft.ts'
import type { BossRespawnedEvent, GameEvent } from '../fight/events.ts'
import type { Rng } from '../rng.ts'
import type { BossTimer, CharacterId, GameState } from '../state/types.ts'

export type { BossTimer } from '../state/types.ts'

/**
 * MVP boss timers (stage 6 Task 3).
 *
 * Which spawns: every spawn of `spawns.json` that carries the boss flag and whose monster is an MVP (`isMvp`). In
 * the data that is 45 spawns of 36 MVPs, each of count 1, no two on the same `${map}:${mobId}` key. The 46th spawn
 * with the boss flag is `abbey03:1873`, the fly form of Beelzebub: it is not an MVP (no MvpExp in the reference) and
 * only turns into the MVP (1874) by its own skill, so it has no timer of its own here.
 *
 * Timers are stored lazily: `GameState.bosses` holds an entry only for a boss that was killed or watched. A key that
 * is a boss spawn but has no entry is alive and was never killed. So a new game (`createNewGame` takes no data)
 * starts with `bosses: {}` and an old save needs no data to migrate; `initBossTimers` and `bossTimers` give the full
 * list for screens.
 */

const spawnIndex = new WeakMap<GameData, ReadonlyMap<string, Spawn>>()

/** `${map}:${mobId}` */
export function bossKey(map: string, mobId: number): string {
  return `${map}:${mobId}`
}

/** The fixed MVP spawns of the data by key, in the order of the map list and each map's spawn list. */
export function bossSpawns(data: GameData): ReadonlyMap<string, Spawn> {
  const known = spawnIndex.get(data)
  if (known !== undefined) return known
  const found = new Map<string, Spawn>()
  for (const map of data.maps()) {
    for (const spawn of data.spawnsOn(map.name)) {
      if (!spawn.boss || data.mob(spawn.mobId)?.isMvp !== true) continue
      const key = bossKey(spawn.map, spawn.mobId)
      if (!found.has(key)) found.set(key, spawn)
    }
  }
  spawnIndex.set(data, found)
  return found
}

function aliveTimer(spawn: Spawn): BossTimer {
  return { map: spawn.map, mobId: spawn.mobId, respawnAtMs: null, lastKilledAtMs: null, lastMvp: null, watched: false }
}

/** A timer for every fixed MVP spawn, all alive and never killed (what a new game has). */
export function initBossTimers(data: GameData): Record<string, BossTimer> {
  const timers: Record<string, BossTimer> = {}
  for (const [key, spawn] of bossSpawns(data)) timers[key] = aliveTimer(spawn)
  return timers
}

/** The timer of one boss spawn: the stored one, or alive and never killed. Undefined for a key that is no boss spawn. */
export function bossTimer(state: GameState, data: GameData, key: string): BossTimer | undefined {
  const spawn = bossSpawns(data).get(key)
  if (spawn === undefined) return undefined
  return state.bosses[key] ?? aliveTimer(spawn)
}

/** Every boss timer of the data, stored or not, in `initBossTimers` order. */
export function bossTimers(state: GameState, data: GameData): Record<string, BossTimer> {
  const timers = initBossTimers(data)
  for (const key of Object.keys(timers)) {
    const stored = state.bosses[key]
    if (stored !== undefined) timers[key] = stored
  }
  return timers
}

/**
 * The moment a timer's boss is back: `respawnAtMs` rounded up to a whole millisecond (the clock moves in whole
 * ones), -Infinity for a boss that is alive, Infinity for a value that is not a number (a state that was never
 * validated): such a boss never comes back by itself.
 */
function dueAtOf(timer: BossTimer | undefined): number {
  const at: unknown = timer?.respawnAtMs
  if (at === null) return -Infinity
  return typeof at === 'number' && !Number.isNaN(at) ? Math.ceil(at) : Infinity
}

/** Whether the boss is alive at `clockMs`: never killed, or its respawn time has come. */
export function bossIsUp(timer: BossTimer, clockMs: number): boolean {
  return dueAtOf(timer) <= clockMs
}

/** The draft's own `bosses` record, copied from the base on first write. */
function putBoss(draft: Draft, key: string, timer: BossTimer): void {
  if (draft.state.bosses === draft.base.bosses) draft.state.bosses = { ...draft.base.bosses }
  draft.state.bosses[key] = timer
}

/** `spawntime = u32max(1000, spawntime)` (mob.cpp:1092): never back sooner than one second. */
const MIN_RESPAWN_MS = 1000

/**
 * How long the boss of a spawn stays dead, rolled as `mob_setdelayspawn` does (mob.cpp:1071-1073): `delay1`, plus
 * `rnd() % delay2` when `delay2` is set, so 0 to `respawnVarianceMs - 1` more; a variance of 0 rolls nothing. Every
 * MVP is status immune, so `boss_spawn_delay` would scale it (mob.cpp:1078-1083), but it is 100 in the reference
 * (conf/battle/monster.conf:157), which leaves it as it is. At least one second (mob.cpp:1092).
 */
export function rollRespawnMs(spawn: Spawn, rng: Rng): number {
  let ms = spawn.respawnMs
  if (spawn.respawnVarianceMs > 0) ms += rng.int(0, spawn.respawnVarianceMs - 1)
  return Math.max(MIN_RESPAWN_MS, ms)
}

/**
 * The boss of `key` died at `atMs` (game time; left out, the draft's clock): its timer runs from then, and `mvpId`
 * is remembered as the last MVP. Returns the new timer, or null without a roll when the key is no boss spawn or the
 * boss was not alive at `atMs` (a boss cannot be killed more often than its timer allows).
 */
export function markBossKilled(
  draft: Draft,
  data: GameData,
  rng: Rng,
  key: string,
  mvpId: CharacterId | null,
  atMs: number = draft.state.clockMs
): BossTimer | null {
  const spawn = bossSpawns(data).get(key)
  if (spawn === undefined) return null
  const timer = draft.state.bosses[key] ?? aliveTimer(spawn)
  if (!bossIsUp(timer, atMs)) return null
  // Fight steps may fall between whole milliseconds; saved timers are whole ones (bosses/timer-shape.ts), so the kill
  // is stored at the next whole millisecond.
  const killedAtMs = Math.ceil(atMs)
  const killed: BossTimer = { ...timer, respawnAtMs: killedAtMs + rollRespawnMs(spawn, rng), lastKilledAtMs: killedAtMs, lastMvp: mvpId }
  putBoss(draft, key, killed)
  return killed
}

/**
 * The earliest moment (rounded up) a stored timer's boss comes back, by `untilMs`; null when none does. Stored
 * entries whose key is no boss spawn of the data are ignored (never due).
 */
export function nextBossRespawnAt(state: GameState, data: GameData, untilMs: number): number | null {
  const spawns = bossSpawns(data)
  let earliest: number | null = null
  for (const [key, timer] of Object.entries(state.bosses)) {
    if (!spawns.has(key)) continue
    const dueAt = dueAtOf(timer)
    if (dueAt === -Infinity || dueAt > untilMs) continue
    if (earliest === null || dueAt < earliest) earliest = dueAt
  }
  return earliest
}

/**
 * Brings back every boss whose time has come by the state's clock (`respawnAtMs: null`), in key order, each with a
 * `bossRespawned` event at the clock. Stored keys that are no boss spawn of the data are left alone. The state given is not changed; it comes back as it was when nothing was due.
 */
export function respawnBosses(state: GameState, data: GameData, events: GameEvent[] | null): GameState {
  const spawns = bossSpawns(data)
  const due = Object.keys(state.bosses)
    .filter((key) => {
      if (!spawns.has(key)) return false
      const dueAt = dueAtOf(state.bosses[key])
      return dueAt !== -Infinity && dueAt <= state.clockMs
    })
    .sort()
  if (due.length === 0) return state
  const bosses = { ...state.bosses }
  for (const key of due) {
    bosses[key] = { ...(bosses[key] as BossTimer), respawnAtMs: null }
    const event: BossRespawnedEvent = { kind: 'bossRespawned', atMs: state.clockMs, key }
    events?.push(event)
  }
  return { ...state, bosses }
}

/**
 * `advance` with the boss respawns that fall due inside the step, as `advanceAcrossJobChanges` does for job changes:
 * the game is stepped (by `step`, the plain `advance`) up to each moment a boss is due, the boss comes back there,
 * and the rest is stepped. So the `bossRespawned` events sit in time order among the others, and the result does
 * not depend on how time is sliced. When a job change and a respawn fall in the same millisecond the order is
 * `bossRespawned` first, then the job-change event (the same however time is sliced). Null when no boss is due by
 * `untilMs`, and the caller steps as usual.
 *
 * A boss hunt (bosses/hunt.ts) can kill a boss INSIDE a step; this wrapper only looks at timers that exist when the
 * step starts, so the kill's respawn time is fed back: the plain step ends its main loop at that moment and does the
 * rest as a new call through this wrapper (engine/advance.ts, `stopAtMs`). One long step and many short ones then
 * agree about when `bossRespawned` fires.
 */
export function advanceAcrossBossRespawns(
  state: GameState,
  data: GameData,
  untilMs: number,
  collectEvents: boolean,
  step: (state: GameState, dtMs: number) => { state: GameState; events: GameEvent[] }
): { state: GameState; events: GameEvent[] } | null {
  if (nextBossRespawnAt(state, data, untilMs) === null) return null
  const events: GameEvent[] = []
  let current = state
  // Each turn steps the clock up to a due moment (a whole number) and brings back at least the bosses due there,
  // which takes them out of the search; a turn that does neither stops the loop.
  for (let at = nextBossRespawnAt(current, data, untilMs); at !== null; at = nextBossRespawnAt(current, data, untilMs)) {
    const startMs = current.clockMs
    if (at > current.clockMs) {
      const stepped = step(current, Math.max(1, Math.ceil(at - current.clockMs)))
      current = stepped.state
      for (const e of stepped.events) events.push(e)
    }
    const before = current
    current = respawnBosses(current, data, collectEvents ? events : null)
    if (current === before && !(current.clockMs >= startMs + 1)) break
  }
  if (untilMs > current.clockMs) {
    const stepped = step(current, untilMs - current.clockMs)
    current = stepped.state
    for (const e of stepped.events) events.push(e)
  }
  return { state: current, events }
}
