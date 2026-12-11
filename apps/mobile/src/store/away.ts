import { runCatchUp, type CatchUpDeps } from './catch-up.ts'
import { elapsedSince } from './elapsed.ts'
import type { AwayReport } from './game-store.ts'

/**
 * A gap shorter than this is a hitch or a glance at another app: it is played at once with its events, so the
 * fight on screen carries on unbroken. A longer one is time away: no events, and a notice (builder's call).
 */
export const AWAY_MIN_MS = 30_000

export interface AwayDeps extends CatchUpDeps {
  /** Plays real time with events, as a frame does. */
  step(realDtMs: number): void
  clearFeed(): void
  setAway(away: AwayReport | null): void
  /** Starts an empty summary of what the parties do in this time away (stage 4 Task 7); left out: none is kept. */
  beginSummary?(): void
}

/**
 * Makes up a gap the frame loop will not play as one frame. Returns when the game is up to date and frames may go on.
 *
 * A long catch-up takes real time itself. That time is made up here too, in further rounds, until what is left is
 * shorter than `AWAY_MIN_MS`: the next frame then plays the rest as a short gap, and the notice and the summary of
 * this time away stay as they are (with the extra time counted in both). Returns the real time after `gapMs` that
 * was made up this way, which the frame loop must not play again (0 for a short gap).
 */
export async function makeUpGap(gapMs: number, deps: AwayDeps): Promise<number> {
  if (gapMs < AWAY_MIN_MS) {
    deps.step(gapMs)
    return 0
  }
  const startedAt = deps.nowMs()
  deps.beginSummary?.()
  deps.setAway({ awayMs: gapMs, coveredMs: 0, done: false })
  let { coveredMs } = await runCatchUp(gapMs, (doneMs) => deps.setAway({ awayMs: gapMs, coveredMs: doneMs, done: false }), deps)
  // The real time this catch-up has taken, and how much of it has been made up.
  let extraMs = 0
  for (;;) {
    const owedMs = Math.floor(elapsedSince(startedAt, deps.nowMs())) - extraMs
    if (owedMs < AWAY_MIN_MS) break
    const awayMs = gapMs + extraMs + owedMs
    const before = coveredMs
    const round = await runCatchUp(owedMs, (doneMs) => deps.setAway({ awayMs, coveredMs: before + doneMs, done: false }), deps)
    coveredMs += round.coveredMs
    extraMs += owedMs
  }
  // The events in the feed are from before the gap; nothing connects them to what the state shows now.
  deps.clearFeed()
  deps.setAway({ awayMs: gapMs + extraMs, coveredMs, done: true })
  return extraMs
}

/** A length of time as the notice shows it: `45 s`, `12 min`, `9 h 10 min`, `3 d 02 h`. */
export function durationText(ms: number): string {
  const seconds = Math.floor(ms / 1_000)
  if (seconds < 60) return `${seconds} s`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes} min`
  const hours = Math.floor(minutes / 60)
  const two = (value: number): string => String(value).padStart(2, '0')
  if (hours < 24) return `${hours} h ${two(minutes % 60)} min`
  return `${Math.floor(hours / 24)} d ${two(hours % 24)} h`
}

/**
 * The notice's sentence: the progress while the time away is still being calculated, and once it is done that every
 * party carried on meanwhile. All of the time away is always calculated, so a report that says less was covered
 * than was away is still shown as done.
 */
export function awayText(away: AwayReport): string {
  if (!away.done) return `Away ${durationText(away.awayMs)}. Calculating: ${durationText(away.coveredMs)} done…`
  return `You were away for ${durationText(away.awayMs)}. Every party carried on meanwhile.`
}
