import { elapsedSince, FRAME_DT_MAX_MS, planFrame } from './elapsed.ts'

export interface LoopDeps {
  /** The wall clock, in milliseconds. The one place real time enters the game. */
  nowMs(): number
  /** Asks for one call on the next display frame; returns a handle for `cancelFrame`. */
  requestFrame(callback: () => void): number
  cancelFrame(handle: number): void
  /** Plays one frame's worth of real time. */
  step(realDtMs: number): void
  /**
   * Makes up a gap too long for one frame. Frames wait until the promise settles. It may resolve to the real time
   * after the gap it also made up (the time the catch-up itself took): the next frame does not play that again.
   */
  makeUpGap(gapMs: number): Promise<number | void>
}

export interface GameLoop {
  /** Starts asking for frames. The first frame after a `stop` sees the whole time stopped as its gap. */
  start(): void
  /** Stops asking for frames (the app went to the background). */
  stop(): void
  /**
   * Counts `gapMs` of real time before now as not yet played: the next frame sees it as part of its gap. For a
   * loaded save, whose game stopped when it was written. Nothing is owed for a gap of 0 or less.
   */
  owe(gapMs: number): void
  /**
   * The opposite of `owe`: `ms` of real time since the last frame has been played some other way (stage 7: while
   * the page was hidden), so the next frame must not play it again. Never moves the loop's clock past now. When that
   * brings the game to within a frame of now, nothing is owed any more.
   */
  played(ms: number): void
  /**
   * Real time went by that nobody played (stage 7: the PC slept while the page was hidden): it stays in the next
   * frame's gap, and until then the game counts as behind the clock (`owesTime`), so nothing saves or uploads it.
   */
  markOwed(): void
  /**
   * True from an `owe` until the frame after it has played the time (a gap being made up counts as owed). The
   * game is then behind the clock (stage 7: online upload waits for it).
   */
  owesTime(): boolean
}

/**
 * The frame loop. Every frame hands the engine exactly the real time since the frame before, measured on the
 * wall clock: a slow frame gets a longer step, so no time is lost and none is counted twice, at any frame rate.
 * A gap above `FRAME_DT_MAX_MS` (a frozen frame, a hidden tab, the app in the background) goes to `makeUpGap`
 * and the frames wait for it; the time that takes is measured too and played afterwards (or made up by
 * `makeUpGap` itself, when it says so).
 */
export function createGameLoop(deps: LoopDeps): GameLoop {
  let running = false
  let makingUp = false
  let handle: number | null = null
  let lastWallMs: number | null = null
  // Set by `owe`, cleared once a frame has played up to now.
  let owed = false

  const schedule = (): void => {
    if (!running || makingUp || handle !== null) return
    handle = deps.requestFrame(onFrame)
  }

  function onFrame(): void {
    handle = null
    if (!running) return
    const now = deps.nowMs()
    const plan = planFrame(elapsedSince(lastWallMs ?? now, now))
    lastWallMs = now
    // This frame plays everything owed so far (as a step or as a gap); a later `owe` sets it again.
    owed = false
    if (plan.kind === 'frame') {
      deps.step(plan.dtMs)
      schedule()
      return
    }
    makingUp = true
    const resume = (): void => {
      makingUp = false
      schedule()
    }
    deps.makeUpGap(plan.gapMs).then((alsoPlayedMs) => {
      if (typeof alsoPlayedMs === 'number' && alsoPlayedMs > 0 && lastWallMs !== null) {
        lastWallMs = Math.min(lastWallMs + alsoPlayedMs, deps.nowMs())
      }
      resume()
    }, resume)
  }

  return {
    start() {
      if (running) return
      running = true
      lastWallMs ??= deps.nowMs()
      schedule()
    },
    stop() {
      running = false
      if (handle !== null) deps.cancelFrame(handle)
      handle = null
    },
    owe(gapMs) {
      if (!(gapMs > 0)) return
      lastWallMs = (lastWallMs ?? deps.nowMs()) - gapMs
      owed = true
    },
    played(ms) {
      if (!(ms > 0) || lastWallMs === null) return
      const now = deps.nowMs()
      lastWallMs = Math.min(lastWallMs + ms, now)
      if (now - lastWallMs <= FRAME_DT_MAX_MS) owed = false
    },
    markOwed() {
      owed = true
    },
    owesTime() {
      return makingUp || owed
    }
  }
}
