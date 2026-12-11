import { createAudioPlayer, type AudioPlayer } from 'expo-audio'
import { ensureAudioMode } from './audio-mode.ts'
import type { CueName } from '../data/asset-lookup.ts'
import type { CuePlayer } from './cue-player-types.ts'

export type { CuePlayer } from './cue-player-types.ts'

/**
 * Cues on the phone: one expo-audio player per cue, made on first use and played again from the start each time.
 * The audio mode (mix with other apps, quiet in silent mode) is set by `ensureAudioMode`, shared with the music voice. The browser and the
 * exe get `cue-player.web.ts` instead; import this module without the file extension.
 */
export function createCuePlayer(sourceOf: (cue: CueName) => number | null): CuePlayer {
  ensureAudioMode()
  const players = new Map<CueName, AudioPlayer | null>()

  function player(cue: CueName): AudioPlayer | null {
    if (players.has(cue)) return players.get(cue) ?? null
    let made: AudioPlayer | null = null
    try {
      const source = sourceOf(cue)
      made = source === null ? null : createAudioPlayer(source)
    } catch {
      made = null
    }
    players.set(cue, made)
    return made
  }

  return {
    play(cue, volume) {
      const audio = player(cue)
      if (audio === null) return
      try {
        audio.volume = Math.min(1, Math.max(0, volume))
        void audio.seekTo(0)?.catch(() => {})
        audio.play()
      } catch {
        // A cue that cannot play is silence.
      }
    },
    release() {
      for (const audio of players.values()) {
        try {
          audio?.remove()
        } catch {
          // Already gone.
        }
      }
      players.clear()
    }
  }
}
