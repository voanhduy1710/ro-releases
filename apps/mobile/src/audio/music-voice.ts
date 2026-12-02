import { createAudioPlayer, setAudioModeAsync } from 'expo-audio'
import type { Voice } from './music-director.ts'

/**
 * A music voice on the phone: an expo-audio player of the bundled track, looping. The browser and the exe get
 * `music-voice.web.ts` instead; import this module without the file extension.
 */
let modeSet = false

export function createMusicVoice(source: number, _track = ''): Voice | null {
  if (!modeSet) {
    modeSet = true
    // Game music should not stop the player's own music app, nor play on after the app leaves the screen.
    void setAudioModeAsync({ shouldPlayInBackground: false, playsInSilentMode: false, interruptionMode: 'mixWithOthers' }).catch(() => {})
  }
  const player = createAudioPlayer(source)
  player.loop = true
  return {
    setVolume: (volume) => { player.volume = volume },
    play: () => player.play(),
    pause: () => player.pause(),
    release: () => player.remove()
  }
}
