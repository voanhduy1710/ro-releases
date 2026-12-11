import { setAudioModeAsync } from 'expo-audio'

let modeSet = false

/**
 * Sets the phone's audio mode once per app, for the music voice and the cue player alike (so cues behave the same
 * in a build with no music): game sound should not stop the player's own music app, nor play on after the app
 * leaves the screen. Never throws.
 */
export function ensureAudioMode(): void {
  if (modeSet) return
  modeSet = true
  try {
    void Promise.resolve(setAudioModeAsync({ shouldPlayInBackground: false, playsInSilentMode: false, interruptionMode: 'mixWithOthers' })).catch(() => {})
  } catch {
    // Silence, not an error.
  }
}
