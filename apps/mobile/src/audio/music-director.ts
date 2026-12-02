/**
 * Plays one looping background track at a time, with a short crossfade when the track changes. It knows nothing
 * of the game: the app tells it which track is wanted, at what volume, and whether the app is in front.
 *
 * A `Voice` is one playing track (expo-audio on the phone, an audio element on web and in the exe). During a
 * crossfade the old voice fades out while the new one fades in; at most two exist at once, and the old one is
 * released when silent. Nothing here throws: a voice that cannot be made just means silence.
 */
export interface Voice {
  setVolume(volume: number): void
  play(): void
  pause(): void
  release(): void
}

export type VoiceFactory = (track: string) => Voice | null

export const FADE_MS = 1200
const TICK_MS = 50

interface Playing {
  track: string
  voice: Voice
  /** 0 to 1: how far faded in. The voice plays at level × volume. */
  level: number
  /** True for the track being faded out. */
  leaving: boolean
  started: boolean
}

export class MusicDirector {
  private voices: Playing[] = []
  private volume = 0
  private active = true
  private timer: ReturnType<typeof setInterval> | null = null
  private wanted: string | null = null

  constructor(private readonly createVoice: VoiceFactory) {}

  /** The track that should be heard, or null for silence. The same track again changes nothing. */
  setTrack(track: string | null): void {
    if (track === this.wanted) return
    this.wanted = track
    for (const playing of this.voices) playing.leaving = playing.track !== track
    if (track !== null && !this.voices.some((playing) => playing.track === track)) {
      let voice: Voice | null = null
      try {
        voice = this.createVoice(track)
      } catch {
        voice = null
      }
      if (voice !== null) {
        // Only one fade-out at a time: a third track drops the oldest one at once.
        while (this.voices.length >= 2) this.drop(this.voices[0]!)
        // Nothing heard yet (first track, or the app was silent): start at full level, no fade-in from silence.
        const audible = this.voices.some((playing) => playing.level > 0 && playing.started)
        this.voices.push({ track, voice, level: audible ? 0 : 1, leaving: false, started: false })
      }
    }
    this.refresh()
  }

  /** 0 to 1; 0 pauses the music (sound or music off). */
  setVolume(volume: number): void {
    this.volume = Math.min(1, Math.max(0, volume))
    this.refresh()
  }

  /** False while the app is in the background: everything pauses, and resumes where it was. */
  setActive(active: boolean): void {
    this.active = active
    this.refresh()
  }

  /** The tracks that have a voice, the one wanted last; for tests and the debug screen. */
  tracks(): string[] {
    return this.voices.map((playing) => playing.track)
  }

  dispose(): void {
    for (const playing of [...this.voices]) this.drop(playing)
    this.stopTimer()
  }

  private get audible(): boolean {
    return this.active && this.volume > 0
  }

  private refresh(): void {
    if (!this.audible) {
      // Paused: a track that was fading out has nothing left to say.
      for (const playing of [...this.voices]) {
        if (playing.leaving) this.drop(playing)
        else this.safely(() => playing.voice.pause())
      }
      for (const playing of this.voices) playing.started = false
      this.stopTimer()
      return
    }
    for (const playing of this.voices) {
      this.safely(() => playing.voice.setVolume(playing.level * this.volume))
      if (!playing.started) {
        playing.started = true
        this.safely(() => playing.voice.play())
      }
    }
    if (this.voices.some((playing) => (playing.leaving ? playing.level > 0 : playing.level < 1))) this.startTimer()
  }

  private tick(): void {
    const step = TICK_MS / FADE_MS
    for (const playing of [...this.voices]) {
      playing.level = playing.leaving ? Math.max(0, playing.level - step) : Math.min(1, playing.level + step)
      if (playing.leaving && playing.level === 0) this.drop(playing)
      else this.safely(() => playing.voice.setVolume(playing.level * this.volume))
    }
    if (!this.voices.some((playing) => (playing.leaving ? playing.level > 0 : playing.level < 1))) this.stopTimer()
  }

  private drop(playing: Playing): void {
    this.voices = this.voices.filter((other) => other !== playing)
    this.safely(() => playing.voice.pause())
    this.safely(() => playing.voice.release())
  }

  private startTimer(): void {
    if (this.timer === null) this.timer = setInterval(() => this.tick(), TICK_MS)
  }

  private stopTimer(): void {
    if (this.timer !== null) clearInterval(this.timer)
    this.timer = null
  }

  private safely(action: () => void): void {
    try {
      action()
    } catch {
      // A broken player must never break the game; it just stays silent.
    }
  }
}

/**
 * Which track the app wants: the login track on the title / creation screen, else the watched party's map
 * (where it stands, else where it is going, else its home), else the track already playing (a map the client
 * gives no music keeps the last one, as the client does).
 */
export function chooseTrack(input: {
  onTitle: boolean
  loginTrack: string | null
  maps: readonly (string | null | undefined)[]
  trackOf: (map: string) => string | null
  current: string | null
}): string | null {
  if (input.onTitle) return input.loginTrack
  for (const map of input.maps) {
    if (map === null || map === undefined) continue
    const track = input.trackOf(map)
    if (track !== null) return track
  }
  return input.current
}
