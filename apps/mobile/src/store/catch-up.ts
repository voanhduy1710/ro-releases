import { elapsedSince } from './elapsed.ts'

/** Game time worked out per engine call while catching up. */
export const CATCHUP_SLICE_MS = 60_000
/** Real work between two pauses that let the screen draw and take touches. */
export const CATCHUP_YIELD_EVERY_MS = 50
/** Real work after which catching up stops and the rest of the time away is dropped (builder's call). */
export const CATCHUP_REAL_BUDGET_MS = 8_000

export interface CatchUpDeps {
  /** Plays this much game time without events. */
  skip(gameMs: number): void
  /** A clock to measure the work by. */
  nowMs(): number
  /** Lets the screen draw and take touches, then carries on. */
  pause(): Promise<void>
}

/**
 * Stage 3's stand-in for the engine's `catchUp` (stage 4): makes up `gapMs` of time away in slices of a minute
 * of game time, with no events, pausing for the screen every 50 ms of work. It stops when the work has taken
 * `CATCHUP_REAL_BUDGET_MS`; what was not covered by then is dropped. `onProgress` is told how much is done
 * before every pause and at the end.
 */
export async function runCatchUp(
  gapMs: number,
  onProgress: (doneMs: number) => void,
  deps: CatchUpDeps
): Promise<{ coveredMs: number }> {
  const wanted = Math.max(0, Math.floor(gapMs))
  let coveredMs = 0
  let workedMs = 0
  let burstStartedAt = deps.nowMs()
  while (coveredMs < wanted) {
    const slice = Math.min(CATCHUP_SLICE_MS, wanted - coveredMs)
    deps.skip(slice)
    coveredMs += slice
    const burstMs = elapsedSince(burstStartedAt, deps.nowMs())
    if (burstMs < CATCHUP_YIELD_EVERY_MS) continue
    workedMs += burstMs
    if (workedMs >= CATCHUP_REAL_BUDGET_MS) break
    onProgress(coveredMs)
    await deps.pause()
    burstStartedAt = deps.nowMs()
  }
  onProgress(coveredMs)
  return { coveredMs }
}
