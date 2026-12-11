import type { CueName } from '../data/asset-lookup.ts'
import { assetUri, type BundledImage } from '../render/asset-uri.ts'
import type { CuePlayer } from './cue-player-types.ts'

/**
 * Cues in the browser and the exe: one `<audio>` element per cue, made on first use and played again from the
 * start each time. Before the page has had a tap the browser refuses to play; that refusal is quiet and the cue
 * is simply not heard (no retry: a late level-up sound would be wrong).
 */
export function createCuePlayer(sourceOf: (cue: CueName) => number | null): CuePlayer {
  const elements = new Map<CueName, HTMLAudioElement | null>()

  function element(cue: CueName): HTMLAudioElement | null {
    if (elements.has(cue)) return elements.get(cue) ?? null
    let audio: HTMLAudioElement | null = null
    if (typeof Audio !== 'undefined') {
      const source = sourceOf(cue)
      const uri = source === null ? null : assetUri(source as BundledImage)
      if (uri !== null) {
        audio = new Audio(uri)
        audio.preload = 'auto'
      }
    }
    elements.set(cue, audio)
    return audio
  }

  return {
    play(cue, volume) {
      const audio = element(cue)
      if (audio === null) return
      try {
        audio.volume = Math.min(1, Math.max(0, volume))
        audio.currentTime = 0
        void audio.play()?.catch(() => {})
      } catch {
        // Not allowed yet, or the file is broken: stay quiet.
      }
    },
    release() {
      for (const audio of elements.values()) {
        if (audio === null) continue
        try {
          audio.pause()
          audio.removeAttribute('src')
          audio.load()
        } catch {
          // Already gone.
        }
      }
      elements.clear()
    }
  }
}
