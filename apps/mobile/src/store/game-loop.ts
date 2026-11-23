import { elapsedSince, planFrame } from './elapsed.ts'

export interface LoopDeps {
  /** The wall clock, in milliseconds. The one place real time enters the game. */
  nowMs(): number
  /** Asks for one call on the next display frame; returns a handle for `cancelFrame`. */
  requestFrame(callback: () => void): number
  cancelFrame(handle: number): void
  /** Plays one frame's worth of real time. */
  step(realDtMs: number): void
  /** Makes up a gap too long for one frame. Frames wait until the promise settles. */
  makeUpGap(gapMs: number): Promise<void>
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
}

/**
 * The frame loop. Every frame hands the engine exactly the real time since the frame before, measured on the
 * wall clock: a slow frame gets a longer step, so no time is lost and none is counted twice, at any frame rate.
 * A gap above `FRAME_DT_MAX_MS` (a frozen frame, a hidden tab, the app in the background) goes to `makeUpGap`
 * and the frames wait for it; the time that takes is measured too and played afterwards.
 */
export function createGameLoop(deps: LoopDeps): GameLoop {
  let running = false
  let makingUp = false
  let handle: number | null = null
  let lastWallMs: number | null = null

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
    deps.makeUpGap(plan.gapMs).then(resume, resume)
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
      if (gapMs > 0) lastWallMs = (lastWallMs ?? deps.nowMs()) - gapMs
    }
  }
}
