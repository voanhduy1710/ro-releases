import { tuning } from '@ro-idle/game-core'

/** Wall-clock time between two automatic uploads while signed in (design 8: every 15–30 minutes; fixed at 20). */
export const ONLINE_AUTOSAVE_INTERVAL_MS = tuning.onlineAutosaveIntervalMs

/**
 * How long quitting the exe waits for the last upload (plan Task 5). It must fit inside the shell's 3 s for the
 * whole flush (apps/desktop main.ts), after the local save; an upload cut off is recognised at the next start by
 * the fingerprint written before sending (online-save.ts, review M3).
 */
export const QUIT_UPLOAD_LIMIT_MS = 2_000

export interface AutoUploadDeps {
  /** One automatic upload; it decides by itself whether it is due (signed in, not paused). Never rejects. */
  upload(): Promise<void>
  setTimer(callback: () => void, ms: number): unknown
  clearTimer(handle: unknown): void
  intervalMs?: number
}

export interface AutoUpload {
  /** The app is in front: an upload every interval from now on. */
  start(): void
  /** No more uploads by timer. */
  stop(): void
  /** The app left the front: the timer stops and one upload runs now. */
  background(): Promise<void>
  /** The exe is quitting: one upload, waited for at most `limitMs`. Never rejects. */
  quit(limitMs?: number): Promise<void>
}

/**
 * When the automatic upload runs: on a timer while the app is in front, when it leaves the front, and when the
 * exe quits. A failure is only a status line (see `online-save.ts`); the next interval simply tries again.
 */
export function createAutoUpload(deps: AutoUploadDeps): AutoUpload {
  const intervalMs = deps.intervalMs ?? ONLINE_AUTOSAVE_INTERVAL_MS
  let timer: unknown = null
  let running = false

  const stopTimer = (): void => {
    if (timer !== null) deps.clearTimer(timer)
    timer = null
  }
  const schedule = (): void => {
    stopTimer()
    if (!running) return
    timer = deps.setTimer(() => {
      timer = null
      void deps
        .upload()
        .catch(() => undefined)
        .then(schedule)
    }, intervalMs)
  }

  return {
    start() {
      if (running) return
      running = true
      schedule()
    },
    stop() {
      running = false
      stopTimer()
    },
    async background() {
      running = false
      stopTimer()
      await deps.upload().catch(() => undefined)
    },
    async quit(limitMs = QUIT_UPLOAD_LIMIT_MS) {
      running = false
      stopTimer()
      let limit: unknown = null
      const late = new Promise<void>((resolve) => {
        limit = deps.setTimer(resolve, limitMs)
      })
      await Promise.race([deps.upload().catch(() => undefined), late])
      deps.clearTimer(limit)
    }
  }
}
