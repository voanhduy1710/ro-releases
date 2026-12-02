import { assetUri, type BundledImage } from '../render/asset-uri.ts'
import type { Voice } from './music-director.ts'

/**
 * A music voice in the browser and the exe: an `<audio>` element, looping. The track is first read whole into
 * memory (a blob), so looping never depends on the server answering range requests (the exe's app:// protocol
 * does not); if that read fails the element is pointed at the address itself.
 *
 * Browsers refuse to start sound before the page has had a tap or key press. Such a refusal is quiet: the voice
 * waits, and the first tap or key anywhere on the page starts every waiting voice.
 */
const waiting = new Set<WebVoice>()
/** Every voice not yet released; read by the dev-only probe below (web checks cannot hear). */
const live = new Set<WebVoice>()
let listening = false

function unlock(): void {
  for (const voice of [...waiting]) voice.retry()
}

function waitForGesture(voice: WebVoice): void {
  waiting.add(voice)
  if (listening || typeof window === 'undefined') return
  listening = true
  for (const type of ['pointerdown', 'keydown', 'touchend'] as const) window.addEventListener(type, unlock, { capture: true })
}

class WebVoice implements Voice {
  private readonly audio: HTMLAudioElement
  private wantPlay = false
  private released = false
  private objectUrl: string | null = null

  constructor(uri: string, readonly track: string) {
    live.add(this)
    this.audio = new Audio()
    this.audio.loop = true
    this.audio.preload = 'auto'
    void fetch(uri)
      .then((response) => (response.ok ? response.blob() : Promise.reject(new Error(String(response.status)))))
      .then((blob) => {
        if (this.released) return
        this.objectUrl = URL.createObjectURL(blob)
        this.audio.src = this.objectUrl
      })
      .catch(() => {
        if (!this.released) this.audio.src = uri
      })
      .then(() => {
        if (this.wantPlay && !this.released) this.retry()
      })
  }

  setVolume(volume: number): void {
    this.audio.volume = Math.min(1, Math.max(0, volume))
  }

  play(): void {
    this.wantPlay = true
    if (this.audio.src !== '') this.retry()
  }

  pause(): void {
    this.wantPlay = false
    waiting.delete(this)
    this.audio.pause()
  }

  release(): void {
    this.released = true
    live.delete(this)
    this.pause()
    this.audio.removeAttribute('src')
    this.audio.load()
    if (this.objectUrl !== null) URL.revokeObjectURL(this.objectUrl)
  }

  probe(): { track: string; paused: boolean; volume: number; time: number; waitingForTap: boolean } {
    return { track: this.track, paused: this.audio.paused, volume: Math.round(this.audio.volume * 100) / 100, time: Math.round(this.audio.currentTime * 10) / 10, waitingForTap: waiting.has(this) }
  }

  retry(): void {
    if (!this.wantPlay || this.released) {
      waiting.delete(this)
      return
    }
    let started: Promise<void> | undefined
    try {
      started = this.audio.play()
    } catch {
      waitForGesture(this)
      return
    }
    waiting.delete(this)
    void started?.catch((error: unknown) => {
      // NotAllowedError: no tap yet. AbortError: paused or released before it started. Either way stay quiet.
      if ((error as { name?: string } | null)?.name === 'NotAllowedError' && this.wantPlay && !this.released) waitForGesture(this)
    })
  }
}

export function createMusicVoice(source: number, track = ''): Voice | null {
  if (typeof Audio === 'undefined' || typeof fetch === 'undefined') return null
  const uri = assetUri(source as BundledImage)
  return uri === null ? null : new WebVoice(uri, track)
}

// Dev builds only: what each voice is doing, for web checks (`__roIdleMusic()` in the console).
if (typeof __DEV__ !== 'undefined' && __DEV__ && typeof globalThis !== 'undefined') {
  (globalThis as { __roIdleMusic?: () => unknown }).__roIdleMusic = () => [...live].map((voice) => voice.probe())
}
