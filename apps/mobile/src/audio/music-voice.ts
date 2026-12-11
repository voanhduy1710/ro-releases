import { createAudioPlayer } from 'expo-audio'
import { ensureAudioMode } from './audio-mode.ts'
import type { Voice } from './music-director.ts'

/**
 * A music voice on the phone: an expo-audio player of the bundled track, looping. The browser and the exe get
 * `music-voice.web.ts` instead; import this module without the file extension.
 */
export function createMusicVoice(source: number, _track = ''): Voice | null {
  ensureAudioMode()
  const player = createAudioPlayer(source)
  player.loop = true
  return {
    setVolume: (volume) => { player.volume = volume },
    play: () => player.play(),
    pause: () => player.pause(),
    release: () => player.remove()
  }
}
