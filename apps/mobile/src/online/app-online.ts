import { CURRENT_SAVE_VERSION } from '@ro-idle/game-core'
import Constants from 'expo-constants'
import { useEffect } from 'react'
import { AppState, Platform } from 'react-native'
import { useStore } from 'zustand'
import { host } from '../platform/host.ts'
import { addQuitFlush } from '../platform/quit-flush.ts'
import { localSave, useSaveStatus } from '../save/app-save.ts'
import { saveStatus } from '../save/save-status.ts'
import { loopOwesTime, oweGameTime } from '../store/app-loop.ts'
import { dispatch, gameStore } from '../store/use-game.ts'
import { createAutoUpload } from './auto-upload.ts'
import type { OnlineBackend } from './backend.ts'
import { createFakeOnlineServer } from './fake-backend.ts'
import { createFrontLook, watchWindow, type PageWindow } from './front-look.ts'
import { readOnlineConfig } from './online-config.ts'
import { UPLOAD_PAUSE_MS } from './online-messages.ts'
import { createOnlineSave, createOnlineStatus, type OnlineStatus } from './online-save.ts'
// No file extension on purpose: the bundler then takes `session-storage.web.ts` for the browser and the exe.
import { onlineMemoryStore, onlineSessionStore } from './session-storage'
import { rememberingSessionStore } from './session-store.ts'
import { createRatesSync, type RatesStatus } from './rates-sync.ts'
import { createSupabaseBackend } from './supabase-backend.ts'

/** NEEDS THE OWNER'S PROJECT: null until `extra.supabaseUrl` and `extra.supabaseAnonKey` are filled in app.json. */
const config = readOnlineConfig(Constants.expoConfig?.extra)

/**
 * Development only (`__DEV__`, the browser): `?online=fake` puts the in-memory fake server behind More → Online
 * save, so the screens can be checked without a project (owner rates 200 / 150). Never in an exported build.
 */
const devFake =
  typeof __DEV__ !== 'undefined' &&
  __DEV__ &&
  host.kind === 'browser' &&
  typeof location !== 'undefined' &&
  new URLSearchParams(location.search).get('online') === 'fake'

function devFakeBackend(): OnlineBackend {
  const server = createFakeOnlineServer({ accounts: { 'owner@example.com': 'secret1' }, nowMs: Date.now() })
  server.nowMs = Date.now() - 3_600_000
  server.setRates(200, 150)
  // A running clock and the real pause between two uploads, so "Save online" twice shows what a player sees.
  Object.defineProperty(server, 'nowMs', { get: () => Date.now() })
  server.minMsBetweenUploads = UPLOAD_PAUSE_MS
  return server.client()
}

const backend: OnlineBackend | null = devFake
  ? devFakeBackend()
  : config === null
    ? null
    : createSupabaseBackend({
        url: config.url,
        anonKey: config.anonKey,
        fetch: (...args) => fetch(...args),
        sessionStore: rememberingSessionStore(onlineSessionStore),
        nowMs: () => Date.now()
      })

/** A reason the game cannot be uploaded, loaded over or given new rates now (loading, making up time away), or null. */
function heldBy(): string | null {
  if (saveStatus.getState().resetting) return 'A local reset is being saved.'
  const { phase } = saveStatus.getState()
  if (phase !== 'ready') return 'Wait until the save on this device is loaded.'
  // After a load the game is behind the clock until the loop has made the gap up: an upload now would lose it.
  return gameStore.getState().away?.done === false || loopOwesTime() ? 'Wait until time away has been worked out.' : null
}

/** The app's one online save: the real backend (or none), the local save and the one game store. */
export const onlineSave = createOnlineSave({
  backend,
  local: localSave,
  getState: () => gameStore.getState().state,
  heldBy,
  catchUp: oweGameTime,
  appSaveVersion: CURRENT_SAVE_VERSION,
  appVersion: Constants.expoConfig?.version ?? 'unknown',
  device: host.kind === 'electron' ? 'exe' : host.kind === 'android' ? 'phone' : 'browser',
  nowMs: () => Date.now(),
  setTimer: (callback, ms) => setTimeout(callback, ms),
  clearTimer: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
  status: createOnlineStatus(backend !== null),
  memory: onlineMemoryStore,
  looked: (result) => frontLook.looked(result),
  log: (line) => console.warn(`[online] ${line}`)
})

/** Looks at the online save again when the app comes to the front, and after a look that got no answer. */
const frontLook = createFrontLook({
  look: () => void onlineSave.lookAgain(),
  answeredAtMs: () => onlineSave.answeredAtMs(),
  nowMs: () => Date.now(),
  setTimer: (callback, ms) => setTimeout(callback, ms),
  clearTimer: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>)
})

const autoUpload = createAutoUpload({
  upload: () => onlineSave.autoUpload(),
  setTimer: (callback, ms) => setTimeout(callback, ms),
  clearTimer: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>)
})

/**
 * The last upload before the exe quits (at most 2 s, inside the shell's 3 s for the whole flush).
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

/**
 * The owner's rates from the online database (`public.ragnarok_game_settings`), applied to the game when it is free. Works
 * signed in or not; in a build without online save the game keeps the last rates it got (or 100/100).
 */
export const ratesSync = createRatesSync({
  backend,
  getSettings: () => gameStore.getState().state.settings,
  held: () => heldBy() !== null,
  apply: (command) => dispatch(command),
  nowMs: () => Date.now(),
  log: (line) => console.warn(`[rates] ${line}`)
})

/** Reads the rates status (last read, problem) for More → Rates. */
export function useRatesStatus<T>(selector: (status: RatesStatus) => T): T {
  return useStore(ratesSync.status, selector)
}

let initStarted = false

/**
 * Online save for the whole app, used once by the root layout: once the local save is ready, reads the session
 * and looks at the online save (the offer at the start); then uploads every 20 minutes while the app is in front
 * and once when it leaves the front, and looks again when it comes back. Does nothing in a build without online save.
 */
export function useOnlineSave(): void {
  const phase = useSaveStatus((status) => status.phase)
  // Rates: read at the start and whenever the app comes back to the front; applied once the game is free (after
  // time away is made up with the save's own rates), and again after anything replaces the game (a load).
  useEffect(() => {
    if (phase !== 'ready') return
    void ratesSync.refresh()
    let queued = false
    const unsubscribe = gameStore.subscribe(() => {
      if (queued) return
      queued = true
      setTimeout(() => {
        queued = false
        ratesSync.applyPending()
      }, 0)
    })
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void ratesSync.refresh()
    })
    return () => {
      unsubscribe()
      subscription.remove()
    }
  }, [phase])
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
    const subscription = AppState.addEventListener('change', (state) => {
      follow(state)
      if (state === 'background' || state === 'inactive') frontLook.left()
      else frontLook.front()
    })
    const unwatch =
      Platform.OS === 'web' && typeof window !== 'undefined'
        ? watchWindow(window as unknown as PageWindow, frontLook, {
            shown: () => AppState.currentState !== 'background',
            nowMs: () => Date.now(),
            setInterval: (callback, ms) => setInterval(callback, ms),
            clearInterval: (handle) => clearInterval(handle as ReturnType<typeof setInterval>)
          })
        : undefined
    return () => {
      subscription.remove()
      unwatch?.()
      frontLook.left()
      autoUpload.stop()
    }
  }, [phase])
}
