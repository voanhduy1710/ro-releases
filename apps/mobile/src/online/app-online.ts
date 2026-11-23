import { CURRENT_SAVE_VERSION } from '@ro-idle/game-core'
import Constants from 'expo-constants'
import { useEffect } from 'react'
import { AppState } from 'react-native'
import { useStore } from 'zustand'
import { host } from '../platform/host.ts'
import { addQuitFlush } from '../platform/quit-flush.ts'
import { localSave, useSaveStatus } from '../save/app-save.ts'
import { saveStatus } from '../save/save-status.ts'
import { loopOwesTime, oweGameTime } from '../store/app-loop.ts'
import { gameStore } from '../store/use-game.ts'
import { createAutoUpload } from './auto-upload.ts'
import { readOnlineConfig } from './online-config.ts'
import { createOnlineSave, createOnlineStatus, type OnlineStatus } from './online-save.ts'
// No file extension on purpose: the bundler then takes `session-storage.web.ts` for the browser and the exe.
import { onlineSessionStore } from './session-storage'
import { createSupabaseBackend } from './supabase-backend.ts'

/** NEEDS THE OWNER'S PROJECT: null until `extra.supabaseUrl` and `extra.supabaseAnonKey` are filled in app.json. */
const config = readOnlineConfig(Constants.expoConfig?.extra)

const backend =
  config === null
    ? null
    : createSupabaseBackend({
        url: config.url,
        anonKey: config.anonKey,
        fetch: (...args) => fetch(...args),
        sessionStore: onlineSessionStore,
        nowMs: () => Date.now()
      })

/** The app's one online save: the real backend (or none), the local save and the one game store. */
export const onlineSave = createOnlineSave({
  backend,
  local: localSave,
  getState: () => gameStore.getState().state,
  heldBy() {
    const { phase } = saveStatus.getState()
    if (phase !== 'ready') return 'Wait until the save on this device is loaded.'
    // After a load the game is behind the clock until the loop has made the gap up: an upload now would lose it.
    return gameStore.getState().away?.done === false || loopOwesTime() ? 'Wait until time away has been worked out.' : null
  },
  catchUp: oweGameTime,
  appSaveVersion: CURRENT_SAVE_VERSION,
  appVersion: Constants.expoConfig?.version ?? 'unknown',
  device: host.kind === 'electron' ? 'exe' : host.kind === 'android' ? 'phone' : 'browser',
  nowMs: () => Date.now(),
  status: createOnlineStatus(config !== null),
  log: (line) => console.warn(`[online] ${line}`)
})

const autoUpload = createAutoUpload({
  upload: () => onlineSave.autoUpload(),
  setTimer: (callback, ms) => setTimeout(callback, ms),
  clearTimer: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>)
})

/**
 * The last upload before the exe quits (at most 5 s; the shell itself waits at most 3 s for the whole flush).
 * Registered with the exe's quit flush below; exported for any other quit path.
 */
export function flushOnline(): Promise<void> {
  return autoUpload.quit()
}

if (backend !== null) addQuitFlush(flushOnline)

/** Reads one part of the online status; the component re-renders when that part changes. */
export function useOnlineStatus<T>(selector: (status: OnlineStatus) => T): T {
  return useStore(onlineSave.status, selector)
}

let initStarted = false

/**
 * Online save for the whole app, used once by the root layout: once the local save is ready, reads the session
 * and looks at the online save (the offer at the start); then uploads every 20 minutes while the app is in front
 * and once when it leaves the front. Does nothing in a build without online save.
 */
export function useOnlineSave(): void {
  const phase = useSaveStatus((status) => status.phase)
  useEffect(() => {
    if (backend === null || phase !== 'ready') return
    if (!initStarted) {
      initStarted = true
      void onlineSave.init()
    }
    const follow = (state: string | null | undefined): void => {
      if (state === 'background' || state === 'inactive') void autoUpload.background()
      else autoUpload.start()
    }
    follow(AppState.currentState)
    const subscription = AppState.addEventListener('change', follow)
    return () => {
      subscription.remove()
      autoUpload.stop()
    }
  }, [phase])
}
