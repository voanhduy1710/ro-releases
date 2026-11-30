import type { DesktopUpdateState } from './bridge-types.ts'

/** How often the exe looks for a new release while it runs (stage 7 plan, Task 3). */
export const UPDATE_CHECK_EVERY_MS = 6 * 60 * 60 * 1000
export const NOT_PACKAGED_MESSAGE = 'updates are checked only by the installed exe'

/** The part of electron-updater's `autoUpdater` used here (a fake in tests). */
export interface AutoUpdaterLike {
  requestHeaders?: Record<string, string> | null
  autoDownload: boolean
  autoInstallOnAppQuit: boolean
  setFeedURL(options: Record<string, unknown>): void
  checkForUpdates(): Promise<unknown>
  downloadUpdate(): Promise<unknown>
  quitAndInstall(isSilent?: boolean, isForceRunAfter?: boolean): void
  on(event: string, listener: (...args: never[]) => void): unknown
}

export interface UpdaterDeps {
  /** electron-updater's `autoUpdater`, asked for only when the build can update (it reads files when first used). */
  autoUpdater(): AutoUpdaterLike
  /** The read-only release token baked in at build time (secrets/update-token.txt); '' when there was none. */
  token: string
  isPackaged: boolean
  feed: { owner: string; repo: string }
  /** Saves the game (the page's flush); resolves when done or given up. */
  flush(): Promise<void>
  /** Tells the page the new state. */
  send(state: DesktopUpdateState): void
  setInterval(callback: () => void, ms: number): unknown
  log(line: string): void
}

export interface Updater {
  /** Starts the check every 6 hours (the page asks for the first one when it has loaded). */
  start(): void
  /** Checks now (one check at a time) and resolves with the state it ends in. Never rejects. */
  check(): Promise<DesktopUpdateState>
  /** Downloads the update if needed, saves the game, then quits into the installer. Rejects with a message. */
  install(): Promise<void>
  state(): DesktopUpdateState
}

/** Release notes as electron-updater hands them: a string, a list of { note } per version, or nothing. */
function notesText(notes: unknown): string {
  if (typeof notes === 'string') return notes
  if (Array.isArray(notes)) {
    return notes
      .map((entry) => (typeof entry === 'object' && entry !== null && typeof (entry as { note?: unknown }).note === 'string' ? (entry as { note: string }).note : ''))
      .filter((note) => note !== '')
      .join('\n\n')
  }
  return ''
}

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error)).split('\n')[0] ?? 'unknown error'

/**
 * The exe's self-update (stage 7 Task 3) over electron-updater: nothing is downloaded until the player says so
 * (`autoDownload: false`), the feed is public GitHub, and every failure becomes a `failed` state with one line.
 * A read token is optional.
 */
export function createUpdater(deps: UpdaterDeps): Updater {
  const blocked = !deps.isPackaged ? NOT_PACKAGED_MESSAGE : null
  let state: DesktopUpdateState = blocked === null ? { kind: 'idle' } : { kind: 'failed', message: blocked }
  let checking: Promise<DesktopUpdateState> | null = null
  let started = false
  let updater: AutoUpdaterLike | null = null

  const set = (next: DesktopUpdateState): void => {
    state = next
    deps.send(next)
  }

  function ready(): AutoUpdaterLike {
    if (updater !== null) return updater
    const made = deps.autoUpdater()
    made.autoDownload = false
    made.autoInstallOnAppQuit = false
    // electron-updater chooses PrivateGitHubProvider whenever feed.token is present, even with private:false.
    // Keep its public provider and pass optional authentication through request headers instead.
    if (deps.token) made.requestHeaders = { Authorization: `Bearer ${deps.token}` }
    made.setFeedURL({ provider: 'github', owner: deps.feed.owner, repo: deps.feed.repo, private: false })
    made.on('checking-for-update', () => set({ kind: 'checking' }))
    made.on('update-available', (info: { version?: unknown; releaseNotes?: unknown }) =>
      set({ kind: 'available', version: String(info?.version ?? ''), notes: notesText(info?.releaseNotes) })
    )
    made.on('update-not-available', () => set({ kind: 'current' }))
    made.on('download-progress', (progress: { percent?: unknown }) =>
      set({ kind: 'downloading', percent: typeof progress?.percent === 'number' ? progress.percent : 0 })
    )
    made.on('update-downloaded', (info: { version?: unknown }) => set({ kind: 'ready', version: String(info?.version ?? '') }))
    made.on('error', (error: unknown) => {
      deps.log(`update error: ${messageOf(error)}`)
      set({ kind: 'failed', message: messageOf(error) })
    })
    updater = made
    return made
  }

  const api: Updater = {
    start() {
      if (blocked !== null || started) return
      started = true
      deps.setInterval(() => void api.check(), UPDATE_CHECK_EVERY_MS)
    },

    check() {
      if (blocked !== null) return Promise.resolve(state)
      // A download under way or done is not thrown away by a check.
      if (state.kind === 'downloading' || state.kind === 'ready') return Promise.resolve(state)
      checking ??= (async () => {
        try {
          const auto = ready()
          set({ kind: 'checking' })
          await auto.checkForUpdates()
          // No event came (the feed answered nothing usable): do not stay "checking" forever.
          if (state.kind === 'checking') set({ kind: 'failed', message: 'no answer from the update server' })
        } catch (error) {
          set({ kind: 'failed', message: messageOf(error) })
        } finally {
          checking = null
        }
        return state
      })()
      return checking
    },

    async install() {
      if (blocked !== null) throw new Error(blocked)
      const auto = ready()
      if (state.kind === 'available') {
        try {
          set({ kind: 'downloading', percent: 0 })
          await auto.downloadUpdate()
        } catch (error) {
          set({ kind: 'failed', message: messageOf(error) })
          throw new Error(`The update could not be downloaded: ${messageOf(error)}`)
        }
      }
      if (state.kind !== 'ready') throw new Error('There is no downloaded update to install.')
      await deps.flush()
      // Silent install (one-click NSIS), and start the game again afterwards.
      auto.quitAndInstall(true, true)
    },

    state: () => state
  }
  return api
}
