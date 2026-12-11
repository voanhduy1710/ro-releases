import { useEffect } from 'react'
import { useStore } from 'zustand'
import { createStore } from 'zustand/vanilla'
import { deviceStorage } from '../save/device-storage'

export interface VisualPreferences { reduceAnimations: boolean; damageNumbers: boolean }
export const DEFAULT_VISUALS: VisualPreferences = { reduceAnimations: false, damageNumbers: true }
export function readVisuals(text: string | null): VisualPreferences {
  try {
    const value = JSON.parse(text ?? '{}') as Partial<VisualPreferences> | null
    return { reduceAnimations: value?.reduceAnimations === true, damageNumbers: value?.damageNumbers !== false }
  } catch { return { ...DEFAULT_VISUALS } }
}
const preferences = createStore<VisualPreferences & { loaded: boolean }>(() => ({ ...DEFAULT_VISUALS, loaded: false }))
let started = false
let changed = false
let writes = Promise.resolve()
/** `loaded` is false until the stored value has been read (or the read failed). Until then callers treat motion as
 *  reduced, so a Sheet or Popup that opens at startup never animates for a player who turned Reduce animations on. */
export function useVisualPreferences(): VisualPreferences & { loaded: boolean } {
  useEffect(() => {
    if (started) return
    started = true
    void deviceStorage.read('visual-preferences')
      .then((text) => { preferences.setState({ ...(changed ? {} : readVisuals(text)), loaded: true }) })
      .catch(() => { preferences.setState({ loaded: true }) })
  }, [])
  return useStore(preferences)
}
/** Device preferences deliberately stay outside the game save and online sync (save v4 is unchanged). */
export function setVisualPreference(key: keyof VisualPreferences, value: boolean): void {
  changed = true
  preferences.setState({ [key]: value })
  const { reduceAnimations, damageNumbers } = preferences.getState()
  const text = JSON.stringify({ reduceAnimations, damageNumbers })
  writes = writes.then(() => deviceStorage.write('visual-preferences', text)).catch(() => {})
}
