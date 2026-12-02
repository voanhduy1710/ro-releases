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
const preferences = createStore<VisualPreferences>(() => ({ ...DEFAULT_VISUALS }))
let started = false
let changed = false
let writes = Promise.resolve()
export function useVisualPreferences(): VisualPreferences {
  useEffect(() => {
    if (started) return
    started = true
    void deviceStorage.read('visual-preferences').then((text) => { if (!changed) preferences.setState(readVisuals(text)) }).catch(() => {})
  }, [])
  return useStore(preferences)
}
/** Device preferences deliberately stay outside the game save and online sync (save v4 is unchanged). */
export function setVisualPreference(key: keyof VisualPreferences, value: boolean): void {
  changed = true
  preferences.setState({ [key]: value })
  const text = JSON.stringify(preferences.getState())
  writes = writes.then(() => deviceStorage.write('visual-preferences', text)).catch(() => {})
}
