import { isNewer, isReleaseVersion } from './compare-versions.ts'
import type { AvailableUpdate, UpdateSource } from './update-source.ts'

/** Builder defaults from the stage 3 plan; real time belongs in the app only. */
export const UPDATE_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1_000
export const UPDATE_TIMEOUT_MS = 8_000

export interface UpdateSnapshot {
  outcome: 'idle' | 'checking' | 'current' | 'available' | 'failed'
  update: AvailableUpdate | null
  offered: boolean
  message: string
  lastCheckedAt: number | null
}
interface CheckerDeps {
  source: UpdateSource
  installed: string
  nowMs(): number
  read(): Promise<string | null>
  write(text: string): Promise<void>
  setTimer(fn: () => void, ms: number): unknown
  clearTimer(handle: unknown): void
}

/** One request at a time, timeout enforced even for transports that ignore AbortSignal. */
export function createUpdateChecker(deps: CheckerDeps) {
  let snapshot: UpdateSnapshot = { outcome: 'idle', update: null, offered: false, message: 'Not checked yet', lastCheckedAt: null }
  let dismissed: string | null = null
  let loaded: Promise<void> | null = null
  let running: Promise<void> | null = null
  const listeners = new Set<() => void>()
  const set = (patch: Partial<UpdateSnapshot>): void => {
    snapshot = { ...snapshot, ...patch }
    for (const listener of listeners) listener()
  }
  const persist = (): Promise<void> => deps.write(JSON.stringify({ dismissed, lastCheckedAt: snapshot.lastCheckedAt })).catch(() => undefined)
  function load(): Promise<void> {
    loaded ??= deps.read().then((text) => {
      if (text === null) return
      try {
        const raw = JSON.parse(text) as { dismissed?: unknown; lastCheckedAt?: unknown }
        if (typeof raw?.dismissed === 'string' && isReleaseVersion(raw.dismissed)) dismissed = raw.dismissed
        if (typeof raw?.lastCheckedAt === 'number' && Number.isFinite(raw.lastCheckedAt) && raw.lastCheckedAt <= deps.nowMs()) set({ lastCheckedAt: raw.lastCheckedAt })
      } catch { /* Bad updater preferences never block the game. */ }
    }).catch(() => undefined)
    return loaded
  }
  async function request(): Promise<void> {
    const controller = new AbortController()
    let timer: unknown = null
    set({ outcome: 'checking', offered: false, update: null, message: 'Checking for updates…' })
    try {
      const timeout = new Promise<never>((_resolve, reject) => {
        timer = deps.setTimer(() => { controller.abort(); reject(new Error('timed out')) }, UPDATE_TIMEOUT_MS)
      })
      const result = await Promise.race([deps.source.check(deps.installed, controller.signal), timeout])
      if (result.kind === 'current') set({ outcome: 'current', message: 'This version is up to date.' })
      else {
        const offered = dismissed === null || isNewer(result.version, dismissed)
        set({ outcome: 'available', update: result, offered, message: offered ? `Version ${result.version} is available.` : `Version ${result.version} was dismissed.` })
      }
    } catch (error) {
      set({ outcome: 'failed', offered: false, update: null, message: `Update check failed: ${error instanceof Error ? error.message : 'network unavailable'}` })
    } finally {
      if (timer !== null) deps.clearTimer(timer)
      set({ lastCheckedAt: deps.nowMs() })
      await persist()
    }
  }
  async function check(force: boolean): Promise<void> {
    await load()
    if (running !== null) return running
    const last = snapshot.lastCheckedAt
    if (!force && last !== null && deps.nowMs() >= last && deps.nowMs() - last < UPDATE_CHECK_INTERVAL_MS) return
    running = request().finally(() => { running = null })
    return running
  }
  return {
    start: () => check(true),
    foreground: () => check(false),
    checkNow: () => check(true),
    async dismiss(version: string) {
      await load()
      if (!isReleaseVersion(version)) return
      dismissed = version
      set({ offered: snapshot.update !== null && isNewer(snapshot.update.version, version) })
      await persist()
    },
    getSnapshot: (): UpdateSnapshot => snapshot,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener) } }
  }
}
