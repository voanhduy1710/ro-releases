import { useEffect, useState } from 'react'

/** Shared display clock. Game speed and saved game time never affect animation timing. */
export const spriteNowMs = (): number => performance.now()

/**
 * The `spriteNowMs()` time at which a canvas clock reads zero. That clock starts with its first drawn frame, which on a
 * busy device comes a good deal later than the mount; counted from the mount, the picture would stay that much behind
 * for good, and a walk would be over (and its sprite put at the end of it) before it was drawn to its end.
 */
export function useClockOrigin(clock: { readonly value: number }): number {
  const [originMs, setOriginMs] = useState(spriteNowMs)
  useEffect(() => {
    let frame = 0
    const look = (): void => {
      const readMs = clock.value
      if (readMs > 0) setOriginMs(spriteNowMs() - readMs)
      else frame = requestAnimationFrame(look)
    }
    frame = requestAnimationFrame(look)
    return () => cancelAnimationFrame(frame)
  }, [clock])
  return originMs
}
