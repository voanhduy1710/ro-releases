import Constants from 'expo-constants'
import { useEffect, useSyncExternalStore } from 'react'
import { AppState } from 'react-native'
// Metro selects .web.ts for the browser; preferences use a separate storage key from saves.
import { deviceStorage } from '../save/device-storage'
import { createGithubReleaseSource } from './github-release-source.ts'
import { createUpdateChecker } from './update-checker.ts'
import type { ReleaseConfig } from './update-source.ts'

const extra = Constants.expoConfig?.extra
export const appVersion = Constants.expoConfig?.version ?? 'unknown'
export const releaseConfig: ReleaseConfig = {
  owner: typeof extra?.updateOwner === 'string' ? extra.updateOwner : '',
  repo: typeof extra?.updateRepo === 'string' ? extra.updateRepo : '',
  token: typeof extra?.updateToken === 'string' ? extra.updateToken : ''
}
export const updateChecker = createUpdateChecker({
  source: createGithubReleaseSource(fetch, releaseConfig), installed: appVersion, nowMs: () => Date.now(),
  read: () => deviceStorage.read('update-preferences'), write: (text) => deviceStorage.write('update-preferences', text),
  setTimer: (fn, ms) => setTimeout(fn, ms), clearTimer: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>)
})

export function useUpdateSnapshot() {
  return useSyncExternalStore(updateChecker.subscribe, updateChecker.getSnapshot, updateChecker.getSnapshot)
}

/** Mounted once; unconfigured development builds stay quiet until the player asks to check. */
export function useAppUpdate(): void {
  useEffect(() => {
    if (!releaseConfig.token) return
    void updateChecker.start()
    const subscription = AppState.addEventListener('change', (state) => { if (state === 'active') void updateChecker.foreground() })
    return () => subscription.remove()
  }, [])
}
