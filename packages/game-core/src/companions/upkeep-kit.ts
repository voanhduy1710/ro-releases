import type { GameData } from '../data/game-data.ts'
import type { Draft } from '../engine/draft.ts'
import type { GameEvent } from '../fight/events.ts'
import type { UpkeepStopReason } from './types.ts'

/** What one `upkeep` call works on: the state being changed, the end of the interval, and where events go (null: nowhere). */
export type UpkeepRun = {
  draft: Draft
  data: GameData
  toMs: number
  events: GameEvent[] | null
}

/**
 * One companion's run of ticks. `dueAt` is the game time of its next tick (Infinity for none). `step` works out
 * that tick, and may count at once the ticks after it, up to `run.toMs`, that touch nothing shared (food, zeny,
 * storage), change nothing the owner's fighter reads and raise no event; every tick that does is left for its own
 * `step`, so `upkeep` can take the ticks of all companions in time order. Each `step` moves `dueAt` later.
 */
export type UpkeepActor = {
  dueAt(run: UpkeepRun): number
  step(run: UpkeepRun, atMs: number): void
}

/**
 * The tick time to use for a stored time: whole milliseconds rounded up; Infinity for none. A time already past
 * (a hand-edited save, or work left by a call that hit its cap) is worked out at its own time by the next call, so
 * the ticks after it fall where they would have fallen.
 */
export function dueTime(stored: number | null): number {
  if (stored === null || !Number.isFinite(stored)) return Infinity
  return Math.ceil(stored)
}

/** How many ticks fall at `atMs`, `atMs + interval` … up to `toMs` (at least the one at `atMs`). */
export function ticksUpTo(atMs: number, toMs: number, interval: number): number {
  return Math.max(1, Math.floor((toMs - atMs) / interval) + 1)
}

/**
 * The stop reason after a stop for `reason`: one `upkeepStopped` event when the upkeep was running (`current`
 * null), none when it was already stopped.
 */
export function stopUpkeep(
  run: UpkeepRun,
  current: UpkeepStopReason | null,
  reason: UpkeepStopReason,
  characterId: string,
  companion: 'pet' | 'homunculus' | 'mercenary',
  atMs: number
): UpkeepStopReason {
  if (current === null) run.events?.push({ kind: 'upkeepStopped', atMs, characterId, companion, reason })
  return reason
}
