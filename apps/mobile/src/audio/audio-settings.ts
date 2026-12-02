/**
 * Sound settings of this device (More > Settings > Sound). Like the display settings they stay outside the game
 * save and online sync, so save v4 is unchanged. `sound` mutes everything the app plays; `music` turns only the
 * background music off; `musicVolume` is 0 to 1. Plain data here; the store is in audio-preferences.ts.
 */
export interface AudioPreferences { sound: boolean; music: boolean; musicVolume: number }
/** Builder's default (owner's task: "music on at a moderate volume"): half volume. */
export const DEFAULT_AUDIO: AudioPreferences = { sound: true, music: true, musicVolume: 0.5 }

export const clampVolume = (volume: number): number => Math.min(1, Math.max(0, Math.round(volume * 100) / 100))

/** Reads stored settings; anything missing or broken takes the default. */
export function readAudio(text: string | null): AudioPreferences {
  try {
    const value = JSON.parse(text ?? '{}') as Partial<Record<keyof AudioPreferences, unknown>> | null
    const volume = value?.musicVolume
    return {
      sound: value?.sound !== false,
      music: value?.music !== false,
      musicVolume: typeof volume === 'number' && Number.isFinite(volume) ? clampVolume(volume) : DEFAULT_AUDIO.musicVolume
    }
  } catch {
    return { ...DEFAULT_AUDIO }
  }
}

/** The volume the music plays at: 0 when sound or music is off. */
export const effectiveMusicVolume = (prefs: AudioPreferences): number => (prefs.sound && prefs.music ? prefs.musicVolume : 0)
