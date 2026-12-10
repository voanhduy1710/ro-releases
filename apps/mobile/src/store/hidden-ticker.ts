/** Wall-clock time between two steps while the page is hidden (stage 7 plan, Task 1). */
export const HIDDEN_TICK_MS = 1_000
/**
 * A longer wait between two ticks than this (the PC slept, the browser froze the page) is not played by the ticker:
 * it is left to the frame loop, which makes it up as time away with the away dialog once the page is shown again.
 * Two minutes also covers Chromium's once-a-minute timers for pages hidden a long time.
 */
export const HIDDEN_TICK_MAX_MS = 120_000
/** Played time between two saves while the page is hidden (the same minute as the automatic save in front). */
export const HIDDEN_SAVE_EVERY_MS = 60_000

export interface HiddenTickerDeps {
  /** The wall clock. */
  nowMs(): number
  setInterval(callback: () => void, ms: number): unknown
  clearInterval(handle: unknown): void
  /** Whether the game may be played now (the save is loaded and no time away is being made up). */
  canPlay(): boolean
  /** Plays `ms` whole milliseconds with nobody watched. */
  play(ms: number): void
  /** Told about the time played, so the frame loop does not play it again when the page is shown. */
  played(ms: number): void
  /**
   * A gap too long to play here went by (the PC slept): it is the frame loop's to make up, and until it has the
   * game is behind the clock and must not be saved or uploaded.
   */
  dropped(gapMs: number): void
  /** Saves the game: called after every `HIDDEN_SAVE_EVERY_MS` played while hidden. */
  save(): void
}

export interface HiddenTicker {
  /** The page was hidden: steps start, one per `HIDDEN_TICK_MS`. */
  start(): void
  /** The page is shown again: the frame loop takes over. */
  stop(): void
}

/**
 * Plays the game while the page is hidden (a minimised exe, a background tab), so the player comes back to a game
 * that has kept going and no away dialog. Each tick plays exactly the wall-clock time since the last one played
 * (whole milliseconds; the fraction waits for the next tick), so slow timers lose nothing and count nothing twice.
 */
export function createHiddenTicker(deps: HiddenTickerDeps): HiddenTicker {
  let handle: unknown = null
  let fromMs = 0
  let sinceSaveMs = 0

  const tick = (): void => {
    const now = deps.nowMs()
    const elapsed = now - fromMs
    if (!(elapsed >= 0) || elapsed > HIDDEN_TICK_MAX_MS) {
      // The clock was set back, or the page was frozen: that time is not ours to play.
      fromMs = now
      if (elapsed > HIDDEN_TICK_MAX_MS) deps.dropped(elapsed)
      return
    }
    if (!deps.canPlay()) {
      // A catch-up is being made up: the time that passes meanwhile is made up by it (its extra rounds), so it is
      // not played again here once it is done.
      fromMs = now
      return
    }
    const whole = Math.floor(elapsed)
    if (whole <= 0) return
    deps.play(whole)
    deps.played(whole)
    fromMs += whole
    sinceSaveMs += whole
    if (sinceSaveMs >= HIDDEN_SAVE_EVERY_MS) {
      sinceSaveMs = 0
      deps.save()
    }
  }

  return {
    start() {
      if (handle !== null) return
      fromMs = deps.nowMs()
      sinceSaveMs = 0
      handle = deps.setInterval(tick, HIDDEN_TICK_MS)
    },
    stop() {
      if (handle === null) return
      deps.clearInterval(handle)
      handle = null
    }
  }
}
