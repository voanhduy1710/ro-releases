import Constants from 'expo-constants'
import { useEffect } from 'react'
import { AppState } from 'react-native'
import { useStore } from 'zustand'
import { host } from '../platform/host.ts'
import { createQuitFlush, isQuitting } from '../platform/quit-flush.ts'
import { loopOwesTime, oweGameTime, setHiddenSave } from '../store/app-loop.ts'
import { gameStore } from '../store/use-game.ts'
// No file extension on purpose: the bundler then takes `device-storage.web.ts` for the browser and the exe.
import { deviceStorage } from './device-storage'
import { createLocalSave } from './local-save.ts'
import { saveStatus, type SaveStatus } from './save-status.ts'

/** The app's one local save: the real storage, the real clock and the one game store. */
export const localSave = createLocalSave({
  storage: deviceStorage,
  appVersion: Constants.expoConfig?.version ?? 'unknown',
  nowMs: () => Date.now(),
  game: {
    getState: () => gameStore.getState().state,
    replaceState: (state) => gameStore.getState().replaceState(state),
    // Also while the loop owes time (a loaded save's gap before its first frame, a sleep while hidden): a save
    // stamped "now" would then lose that time.
    isCatchingUp: () => gameStore.getState().away?.done === false || loopOwesTime()
  },
  owe: oweGameTime,
  status: saveStatus,
  setTimer: (callback, ms) => setTimeout(callback, ms),
  clearTimer: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
  log: (line) => console.warn(`[save] ${line}`)
})

export const { saveNow, loadOnStart } = localSave

/** Reads one part of the save's status; the component re-renders when that part changes. */
export function useSaveStatus<T>(selector: (status: SaveStatus) => T): T {
  return useStore(saveStatus, selector)
}

// The save is read once per run of the app, however often the root layout mounts.
let loadStarted = false

/**
 * Loads the save at the start, saves every minute while the app is in front, and once more when it leaves the
 * front (on the web: when the tab is hidden or closed). Used once, by the root layout, after `useGameLoop`: the
 * loop then stops first, and the game saved is the one it stopped at.
 */
export function useLocalSave(): void {
  useEffect(() => {
    if (!loadStarted) {
      loadStarted = true
      void loadOnStart()
      // The exe: quitting (closing the window, an update's restart) first saves here, then runs the steps added
      // with `addQuitFlush` (platform/quit-flush.ts). The shell waits for it at most 3 s.
      host.bridge?.onBeforeQuit(createQuitFlush(() => saveNow()))
      // Web: a hidden page plays on (store/hidden-ticker.ts) and saves once a minute.
      setHiddenSave(() => {
        if (!isQuitting()) void saveNow()
      })
    }
    const follow = (state: string | null | undefined): void => {
      // The exe is closing: its quit flush has saved; a save started now would be cut off by the exit.
      if (isQuitting()) return
      if (state === 'background' || state === 'inactive') void localSave.background()
      else localSave.foreground()
    }
    follow(AppState.currentState)
    const subscription = AppState.addEventListener('change', follow)
    return () => subscription.remove()
  }, [])
}
