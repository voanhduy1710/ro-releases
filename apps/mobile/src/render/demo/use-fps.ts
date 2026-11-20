import { useEffect, useState } from 'react'

export interface FpsReading {
  /** Display frames per second over the last second. */
  fps: number
  /** The longest gap between two frames in that second, in ms. */
  worstFrameMs: number
}

/** Counts display frames on the thread React runs on, and reports once a second. */
export function useFps(): FpsReading {
  const [reading, setReading] = useState<FpsReading>({ fps: 0, worstFrameMs: 0 })
  useEffect(() => {
    let handle = 0
    let frames = 0
    let worst = 0
    let windowStart = performance.now()
    let last = windowStart
    const onFrame = () => {
      const now = performance.now()
      frames += 1
      worst = Math.max(worst, now - last)
      last = now
      if (now - windowStart >= 1000) {
        setReading({ fps: Math.round((frames * 1000) / (now - windowStart)), worstFrameMs: Math.round(worst) })
        frames = 0
        worst = 0
        windowStart = now
      }
      handle = requestAnimationFrame(onFrame)
    }
    handle = requestAnimationFrame(onFrame)
    return () => cancelAnimationFrame(handle)
  }, [])
  return reading
}
