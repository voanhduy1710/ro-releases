/** The longest gap between two frames that is still played as one frame; anything longer is time away. */
export const FRAME_DT_MAX_MS = 250

/**
 * Real milliseconds from one reading of the wall clock to the next. Never negative: when the phone's clock is set
 * back, no time has passed as far as the game is concerned.
 */
export function elapsedSince(lastWallMs: number, nowWallMs: number): number {
  const elapsed = nowWallMs - lastWallMs
  return elapsed > 0 ? elapsed : 0
}

export type FramePlan = { kind: 'frame'; dtMs: number } | { kind: 'catchUp'; gapMs: number }

/** What to do with the time since the last frame: play it as a frame, or make it up as time away. */
export function planFrame(dtMs: number): FramePlan {
  return dtMs > FRAME_DT_MAX_MS ? { kind: 'catchUp', gapMs: dtMs } : { kind: 'frame', dtMs }
}
