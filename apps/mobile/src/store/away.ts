import { CATCHUP_REAL_BUDGET_MS, runCatchUp, type CatchUpDeps } from './catch-up.ts'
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
  bankOverflow?(ms: number): number
}

/**
 * Makes up a gap the frame loop will not play as one frame. Returns when the game is up to date (or the
 * catch-up budget ran out) and frames may go on.
 */
export async function makeUpGap(gapMs: number, deps: AwayDeps): Promise<void> {
  if (gapMs < AWAY_MIN_MS) {
    deps.step(gapMs)
    return
  }
  deps.beginSummary?.()
  deps.setAway({ awayMs: gapMs, coveredMs: 0, done: false })
  const { coveredMs } = await runCatchUp(gapMs, (doneMs) => deps.setAway({ awayMs: gapMs, coveredMs: doneMs, done: false }), deps)
  // The events in the feed are from before the gap; nothing connects them to what the state shows now.
  deps.clearFeed()
  const bankedMs = coveredMs < gapMs ? deps.bankOverflow?.(Math.floor(gapMs - coveredMs)) ?? 0 : 0
  deps.setAway({ awayMs: gapMs, coveredMs, done: true, ...(bankedMs > 0 ? { bankedMs } : {}) })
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
 * The notice's sentence. When the calculation's real-time budget (`CATCHUP_REAL_BUDGET_MS`) ran out before the whole
 * gap was worked out, it says so: how much was covered out of how much, and that the rest is dropped.
 */
export function awayText(away: AwayReport): string {
  if (away.kind === 'bank') return `Time bank: ${durationText(away.coveredMs)} simulated.`
  if (!away.done) return `Away ${durationText(away.awayMs)}. Calculating: ${durationText(away.coveredMs)} done…`
  const total = Math.floor(away.awayMs)
  if (away.coveredMs < total) {
    const banked = away.bankedMs ?? 0
    return `Away ${durationText(away.awayMs)}: ${durationText(away.coveredMs)} of it was worked out before the ${CATCHUP_REAL_BUDGET_MS / 1_000} s time limit for the calculation; ${banked > 0 ? `${durationText(banked)} banked; ` : ''}the other ${durationText(Math.max(0, total - away.coveredMs - banked))} is dropped.`
  }
  return `You were away for ${durationText(away.awayMs)}. Every party carried on meanwhile.`
}
