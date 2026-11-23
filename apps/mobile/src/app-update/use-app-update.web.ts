import Constants from 'expo-constants'
import { useEffect, useSyncExternalStore } from 'react'
import { host } from '../platform/host.ts'
// Metro selects .web.ts for the browser; preferences use a separate storage key from saves.
import { deviceStorage } from '../save/device-storage'
import { createDesktopUpdates } from './desktop-update.ts'
import type { ReleaseConfig } from './update-source.ts'

/**
 * The web twin of `use-app-update.ts` (same exports, so `UpdatePopup` and More use either): on the exe the shell's
 * updater (electron-updater) feeds the popup; in a plain browser nothing is checked.
 */
export const appVersion = host.bridge?.appVersion || (Constants.expoConfig?.version ?? 'unknown')
/** Not used on the web: the exe's updater reads its own feed in the shell. No token is ever in the web build. */
export const releaseConfig: ReleaseConfig = { owner: '', repo: '', token: '' }
export const updateChecker = createDesktopUpdates({
  bridge: host.bridge,
  read: () => deviceStorage.read('update-preferences'),
  write: (text) => deviceStorage.write('update-preferences', text),
  nowMs: () => Date.now()
})

/** On the exe: downloads the update, then the shell saves and restarts into the installer. Null elsewhere. */
export const desktopInstall: ((onProgress: (fraction: number) => void) => Promise<void>) | null = updateChecker.canInstall
  ? (onProgress) => updateChecker.install(onProgress)
  : null

export function useUpdateSnapshot() {
  return useSyncExternalStore(updateChecker.subscribe, updateChecker.getSnapshot, updateChecker.getSnapshot)
}

/** Mounted once: on the exe, the first check (the shell checks again every 6 hours). */
export function useAppUpdate(): void {
  useEffect(() => {
    if (host.bridge !== null) void updateChecker.start()
  }, [])
}
