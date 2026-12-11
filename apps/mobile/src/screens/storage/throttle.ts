import { useEffect, useRef, useState } from 'react'

/** While drops come in, the Storage tab's lists are worked out again at most this often. A filter, sort or search is at once. */
export const STORAGE_REFRESH_MS = 1_000

/** What `createThrottle` hands back. */
export interface Throttle {
  /** Something changed: run now when the last run is at least `ms` ago, else once when the interval ends. */
  poke(): void
  /** Runs now, whatever the interval, and drops a waiting run. */
  flush(): void
  /** Forgets a waiting run (unmount). */
  cancel(): void
}

/**
 * Runs `run` at most once per `ms`: the first poke after a quiet spell runs at once, pokes inside the interval are
 * folded into one run at its end. Timers are the global ones, so tests can use fake timers.
 */
export function createThrottle(ms: number, run: () => void): Throttle {
  let last = -Infinity
  let timer: ReturnType<typeof setTimeout> | null = null
  const fire = (): void => {
    timer = null
    last = Date.now()
    run()
  }
  return {
    poke() {
      if (timer !== null) return
      const wait = last + ms - Date.now()
      if (wait <= 0) fire()
      else timer = setTimeout(fire, wait)
    },
    flush() {
      if (timer !== null) clearTimeout(timer)
      fire()
    },
    cancel() {
      if (timer !== null) clearTimeout(timer)
      timer = null
    }
  }
}

/**
 * `value`, passed on at most once per `ms`. While `active` is false the old value is kept; when it turns true again
 * a changed value comes through at once.
 */
export function useThrottled<T>(value: T, ms: number, active = true): T {
  const [shown, setShown] = useState(value)
  const latest = useRef(value)
  latest.current = value
  const throttle = useRef<Throttle | null>(null)
  if (throttle.current === null) throttle.current = createThrottle(ms, () => setShown(() => latest.current))
  const wasActive = useRef(active)
  useEffect(() => () => throttle.current?.cancel(), [])
  useEffect(() => {
    const woke = active && !wasActive.current
    wasActive.current = active
    if (!active) throttle.current?.cancel()
    else if (value !== shown) {
      if (woke) throttle.current?.flush()
      else throttle.current?.poke()
    }
  }, [value, active, shown])
  return shown
}
