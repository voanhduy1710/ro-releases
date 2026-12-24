import { useCallback, useEffect, useState } from 'react'
import { type FrameInfo, type SharedValue, useFrameCallback, useSharedValue } from 'react-native-reanimated'
import { spriteNowMs } from './sprite-clock.ts'

/** The first frame of a canvas may come this long after its mount and still be told by its own time. */
const FIRST_FRAME_MAX_MS = 60_000
/** Where frames are counted on another clock: how long the difference is looked for, and how often. */
const LOOK_MS = 1000
const LOOK_EVERY_MS = 5
/** A correction is spread out, this much per frame, so that nothing on its way is seen to jump. */
const EASE_MS = 2
/** Further off than this it is set right at once: spread out, the picture would be late for minutes. */
const EASE_MAX_MS = 1000

/**
 * The time of the frame being drawn, on the `spriteNowMs()` clock. A browser stamps every frame with that very clock, so
 * the stamp is taken as it is. Reading the two clocks side by side instead is wrong by a frame, and the first frames of
 * a page take 100 ms and more: the picture was that much behind, or ahead, for as long as the canvas stayed.
 *
 * A phone may count its frames from another moment. There the difference is measured: whatever delays a reading makes it
 * larger, so the smallest of many is the right one.
 */
export function useSpriteClock(): SharedValue<number> {
  const [mountedMs] = useState(spriteNowMs)
  const shown = useSharedValue(mountedMs)
  /** Time since the first frame, or -1 while the frames' own time can be used. */
  const counted = useSharedValue(-1)
  const originMs = useSharedValue(mountedMs)
  const wantedMs = useSharedValue(mountedMs)

  const onFrame = useCallback((info: FrameInfo) => {
    'worklet'
    const firstMs = info.timestamp - info.timeSinceFirstFrame
    if (firstMs > mountedMs - 100 && firstMs < mountedMs + FIRST_FRAME_MAX_MS) {
      shown.value = info.timestamp
      return
    }
    counted.value = info.timeSinceFirstFrame
    const offMs = wantedMs.value - originMs.value
    originMs.value += Math.abs(offMs) > EASE_MAX_MS ? offMs : Math.max(-EASE_MS, Math.min(EASE_MS, offMs))
    shown.value = originMs.value + info.timeSinceFirstFrame
  }, [mountedMs, shown, counted, originMs, wantedMs])
  useFrameCallback(onFrame)

  useEffect(() => {
    let smallest = Infinity
    // Counted from the first reading: a page that was hidden may draw its first frame long after the mount.
    let lookUntilMs = Infinity
    const timer = setInterval(() => {
      const readMs = counted.value
      if (readMs > 0) {
        if (smallest === Infinity) lookUntilMs = spriteNowMs() + LOOK_MS
        smallest = Math.min(smallest, spriteNowMs() - readMs)
        wantedMs.value = smallest
      }
      // Frames that carry the right time themselves need no looking.
      const told = readMs === -1 && shown.value !== mountedMs
      if (told || spriteNowMs() > lookUntilMs) clearInterval(timer)
    }, LOOK_EVERY_MS)
    return () => clearInterval(timer)
  }, [mountedMs, shown, counted, wantedMs])
  return shown
}
