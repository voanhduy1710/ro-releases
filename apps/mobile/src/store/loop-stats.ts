/** What the debug line shows about the last stretch of frames. */
export interface LoopReading {
  /** Engine steps (frames) per second. */
  fps: number
  /** Average time one frame's engine step took, in ms. */
  engineMs: number
  /** The slowest engine step in the stretch, in ms. */
  engineMsMax: number
  eventsPerSecond: number
}

export interface LoopStats {
  /** Called by the loop after every frame's step. */
  frame(engineMs: number, events: number): void
  /** The figures since the last reading; starts the next stretch. */
  read(nowMs: number): LoopReading
}

/** Counts frames, engine time and events between two readings. Kept outside the store: reading it re-renders nothing. */
export function createLoopStats(startMs: number): LoopStats {
  let since = startMs
  let frames = 0
  let engineTotal = 0
  let engineMax = 0
  let events = 0
  return {
    frame(engineMs, count) {
      frames += 1
      engineTotal += engineMs
      engineMax = Math.max(engineMax, engineMs)
      events += count
    },
    read(nowMs) {
      const seconds = Math.max(nowMs - since, 1) / 1_000
      const reading: LoopReading = {
        fps: frames / seconds,
        engineMs: frames === 0 ? 0 : engineTotal / frames,
        engineMsMax: engineMax,
        eventsPerSecond: events / seconds
      }
      since = nowMs
      frames = 0
      engineTotal = 0
      engineMax = 0
      events = 0
      return reading
    }
  }
}
