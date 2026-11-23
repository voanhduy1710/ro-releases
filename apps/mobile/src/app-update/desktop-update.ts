import type { DesktopUpdateState, RoidleBridge } from '../platform/host.ts'
import { isNewer, isReleaseVersion } from './compare-versions.ts'
import type { UpdateSnapshot } from './update-checker.ts'

export interface DesktopUpdatesDeps {
  /** The exe's bridge, or null in a plain browser (which has nothing to update). */
  bridge: RoidleBridge | null
  /** Where the dismissed version is kept (the same small preferences file the phone uses). */
  read(): Promise<string | null>
  write(text: string): Promise<void>
  nowMs(): number
}

/**
 * Stage 7 Task 3: the update checker of the web build, with the same face as the phone's (`update-checker.ts`) so
 * that `UpdatePopup` and More show it unchanged. On the exe it is fed by the shell's updater
 * (`DesktopUpdateState`, electron-updater); `install` asks the shell to download, save and restart. In a plain
 * browser it never checks and says why.
 */
export function createDesktopUpdates(deps: DesktopUpdatesDeps) {
  const bridge = deps.bridge
  let snapshot: UpdateSnapshot = {
    outcome: 'idle',
    update: null,
    offered: false,
    message: bridge === null ? 'Updates come with the Android app and the Windows exe.' : 'Not checked yet',
    lastCheckedAt: null
  }
  let dismissed: string | null = null
  let loaded: Promise<void> | null = null
  let progress: ((fraction: number) => void) | null = null
  let unsubscribe: (() => void) | null = null
  /** The shell's last state: an install after a failure checks again first (the shell has no update to install). */
  let shellKind: DesktopUpdateState['kind'] = 'idle'
  const listeners = new Set<() => void>()

  const set = (next: UpdateSnapshot): void => {
    snapshot = next
    for (const listener of listeners) listener()
  }
  const load = (): Promise<void> => {
    loaded ??= deps
      .read()
      .then((text) => {
        if (text === null) return
        const raw = JSON.parse(text) as { dismissed?: unknown }
        if (typeof raw?.dismissed === 'string' && isReleaseVersion(raw.dismissed)) dismissed = raw.dismissed
      })
      .catch(() => undefined)
    return loaded
  }
  const offeredFor = (version: string): boolean => dismissed === null || isNewer(version, dismissed)

  /** The shell's state, as the phone's snapshot. */
  function apply(state: DesktopUpdateState): void {
    const now = deps.nowMs()
    shellKind = state.kind
    // An update already offered stays offered through a new check or a failure (the popup keeps it, shows why).
    const keep = snapshot.update !== null ? { update: snapshot.update, offered: snapshot.offered } : { update: null, offered: false }
    switch (state.kind) {
      case 'idle':
        return set({ ...snapshot, outcome: 'idle', message: state.message ?? 'Not checked yet' })
      case 'checking':
        return set({ ...snapshot, ...keep, outcome: snapshot.update !== null ? 'available' : 'checking', message: 'Checking for updates…' })
      case 'current':
        return set({ outcome: 'current', update: null, offered: false, message: 'This version is up to date.', lastCheckedAt: now })
      case 'failed':
        return set({
          ...keep,
          outcome: snapshot.update !== null ? 'available' : 'failed',
          message: snapshot.update !== null ? `Update failed: ${state.message ?? 'network unavailable'}` : `Update check failed: ${state.message ?? 'network unavailable'}`,
          lastCheckedAt: now
        })
      case 'available': {
        const offered = offeredFor(state.version)
        return set({
          outcome: 'available',
          update: { kind: 'available', version: state.version, assetId: 0, sizeBytes: 0, notes: state.notes },
          offered,
          message: offered ? `Version ${state.version} is available.` : `Version ${state.version} was dismissed.`,
          lastCheckedAt: now
        })
      }
      case 'downloading':
        progress?.(Math.max(0, Math.min(1, state.percent / 100)))
        return set({ ...snapshot, message: `Downloading the update… ${Math.floor(state.percent)}%` })
      case 'ready':
        progress?.(1)
        return set({ ...snapshot, message: `Version ${state.version} is ready; the game restarts to install it.` })
    }
  }

  async function check(): Promise<void> {
    await load()
    if (bridge === null) return
    unsubscribe ??= bridge.update.onState(apply)
    try {
      apply(await bridge.update.check())
    } catch (error) {
      apply({ kind: 'failed', message: error instanceof Error ? error.message : 'network unavailable' })
    }
  }

  return {
    /** The update can be installed from the page (only on the exe). */
    canInstall: bridge !== null,
    start: check,
    /** The shell checks again every 6 hours by itself; coming back to the page checks nothing. */
    foreground: async (): Promise<void> => undefined,
    checkNow: check,
    async dismiss(version: string): Promise<void> {
      await load()
      if (!isReleaseVersion(version)) return
      dismissed = version
      set({ ...snapshot, offered: snapshot.update !== null && isNewer(snapshot.update.version, version) })
      await deps.write(JSON.stringify({ dismissed, lastCheckedAt: snapshot.lastCheckedAt })).catch(() => undefined)
    },
    /**
     * Downloads the update (progress 0 to 1 as the shell reports it), then the shell saves the game and restarts
     * into the installer. Rejects with the shell's message when the download fails.
     */
    async install(onProgress: (fraction: number) => void): Promise<void> {
      if (bridge === null) throw new Error('Updates are installed by the Windows exe.')
      progress = onProgress
      try {
        // After a failure (or before any check) the shell has nothing to install: look again first.
        if (shellKind !== 'available' && shellKind !== 'downloading' && shellKind !== 'ready') {
          await check()
          const after = shellKind as DesktopUpdateState['kind'] // changed by check(), which TypeScript cannot see
          if (after !== 'available' && after !== 'ready') throw new Error(snapshot.message)
        }
        await bridge.update.install()
      } finally {
        progress = null
      }
    },
    getSnapshot: (): UpdateSnapshot => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    }
  }
}

export type DesktopUpdates = ReturnType<typeof createDesktopUpdates>
