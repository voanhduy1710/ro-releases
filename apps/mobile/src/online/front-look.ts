import type { LookResult } from './online-save.ts'

/**
 * No look sooner than this after the last answer about the online save. The server takes one upload a minute from an
 * account (docs/online-save.md, Limits), so an earlier look could hardly find anything new.
 */
export const LOOK_PAUSE_MS = 60_000
/** After a look with no answer (no network, the server is down) the next ones come after these waits; the last one repeats. */
export const LOOK_RETRY_MS = [60_000, 120_000, 300_000, 600_000, 1_200_000] as const
/** A window that lost the keyboard for less than this (a glance at another window) was not left. */
export const WINDOW_LEFT_MS = 60_000
/** How often the sleep watch looks at the clock (no request), and the gap that means the PC slept. */
export const SLEEP_WATCH_MS = 30_000
export const SLEPT_MS = 90_000

export interface FrontLookDeps {
  /** Asks; what came of it is told to `looked`, like that of every other look. */
  look(): void
  /** Wall-clock time of the last answer about the online save (a look, an upload, a load), or null. */
  answeredAtMs(): number | null
  nowMs(): number
  setTimer(callback: () => void, ms: number): unknown
  clearTimer(handle: unknown): void
}

export interface FrontLook {
  /** A look came to this (at the start, after signing in, asked from here): without an answer it is asked again. */
  looked(result: LookResult): void
  /** The app or window came to the front. */
  front(): void
  /** It left the front: nothing is asked until it is back. */
  left(): void
  /** The device says the network is there again. */
  networkBack(): void
}

/**
 * When a running app looks at the online save again: each time it comes to the front, and after a look that got no
 * answer until one does. One request a minute at the most, none while the app is not in front.
 */
export function createFrontLook(deps: FrontLookDeps): FrontLook {
  let inFront = true
  let timer: unknown = null
  /** Looks in a row without an answer; 0: none is owed. */
  let failures = 0

  const callOff = (): void => {
    if (timer !== null) deps.clearTimer(timer)
    timer = null
  }
  const lookIn = (ms: number): void => {
    callOff()
    timer = deps.setTimer(() => {
      timer = null
      deps.look()
    }, ms)
  }
  const soon = (): void => {
    const at = deps.answeredAtMs()
    const since = at === null ? Infinity : deps.nowMs() - at
    // A clock set back gives a negative time: asked at once rather than after hours.
    lookIn(since >= 0 && since < LOOK_PAUSE_MS ? LOOK_PAUSE_MS - since : 0)
  }

  return {
    looked(result) {
      failures = result === 'noAnswer' ? failures + 1 : 0
      if (failures > 0 && inFront) lookIn(LOOK_RETRY_MS[Math.min(failures, LOOK_RETRY_MS.length) - 1]!)
    },
    front() {
      inFront = true
      soon()
    },
    left() {
      inFront = false
      callOff()
    },
    networkBack() {
      if (inFront && failures > 0) soon()
    }
  }
}

/** The part of the page's `window` that tells about the front (a test passes its own). */
export interface PageWindow {
  addEventListener(type: 'focus' | 'blur' | 'online', listener: () => void): void
  removeEventListener(type: 'focus' | 'blur' | 'online', listener: () => void): void
}

export interface WindowWatchDeps {
  /** False while the page is hidden or minimised: coming back from that is the app state's to tell. */
  shown(): boolean
  nowMs(): number
  setInterval(callback: () => void, ms: number): unknown
  clearInterval(handle: unknown): void
}

/**
 * The exe and the browser only: what the app state does not tell (it knows hidden and shown). The window can be left
 * open behind another one, the PC can sleep with the window in front, and the page hears when the network is back.
 * Returns what ends the watch.
 */
export function watchWindow(page: PageWindow, look: Pick<FrontLook, 'front' | 'networkBack'>, deps: WindowWatchDeps): () => void {
  let leftAt: number | null = null
  let lastTickAt = deps.nowMs()
  const blur = (): void => void (leftAt = deps.nowMs())
  const focus = (): void => {
    const away = leftAt === null ? 0 : deps.nowMs() - leftAt
    leftAt = null
    if (away >= WINDOW_LEFT_MS && deps.shown()) look.front()
  }
  const online = (): void => look.networkBack()
  const watch = deps.setInterval(() => {
    const now = deps.nowMs()
    const gap = now - lastTickAt
    lastTickAt = now
    if (gap >= SLEPT_MS && leftAt === null && deps.shown()) look.front()
  }, SLEEP_WATCH_MS)
  page.addEventListener('blur', blur)
  page.addEventListener('focus', focus)
  page.addEventListener('online', online)
  return () => {
    deps.clearInterval(watch)
    page.removeEventListener('blur', blur)
    page.removeEventListener('focus', focus)
    page.removeEventListener('online', online)
  }
}
