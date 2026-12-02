import { useEffect } from 'react'
import { useStore } from 'zustand'
import { createStore } from 'zustand/vanilla'
import { deviceStorage } from '../save/device-storage'
import { clampVolume, DEFAULT_AUDIO, readAudio, type AudioPreferences } from './audio-settings.ts'

export { DEFAULT_AUDIO, effectiveMusicVolume, readAudio, type AudioPreferences } from './audio-settings.ts'

/** The device file (phone) or storage key (web, exe) of the sound settings; never part of the save. */
export const AUDIO_STORAGE_KEY = 'audio-preferences'

export const audioPreferences = createStore<AudioPreferences>(() => ({ ...DEFAULT_AUDIO }))
let started = false
let changed = false
let writes = Promise.resolve()

/** Loads the stored settings once (any caller may start it); before that the defaults apply. */
export function loadAudioPreferences(): void {
  if (started) return
  started = true
  void deviceStorage.read(AUDIO_STORAGE_KEY).then((text) => { if (!changed) audioPreferences.setState(readAudio(text)) }).catch(() => {})
}

export function useAudioPreferences(): AudioPreferences {
  useEffect(loadAudioPreferences, [])
  return useStore(audioPreferences)
}

export function setAudioPreference<K extends keyof AudioPreferences>(key: K, value: AudioPreferences[K]): void {
  changed = true
  audioPreferences.setState({ [key]: key === 'musicVolume' ? clampVolume(value as number) : value } as Partial<AudioPreferences>)
  const text = JSON.stringify(audioPreferences.getState())
  writes = writes.then(() => deviceStorage.write(AUDIO_STORAGE_KEY, text)).catch(() => {})
}
