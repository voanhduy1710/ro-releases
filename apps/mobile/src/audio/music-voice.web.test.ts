import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../render/asset-uri.ts', () => ({ assetUri: (source: unknown) => (source === 0 ? null : `http://game/music/${String(source)}.ogg`) }))

/** A stand-in `<audio>`: play() refuses with NotAllowedError until `allowed` is set, as a browser does before a tap. */
class FakeAudio {
  static allowed = false
  static made: FakeAudio[] = []
  src = ''
  loop = false
  preload = ''
  volume = 1
  paused = true
  currentTime = 0
  plays = 0
  constructor() { FakeAudio.made.push(this) }
  play(): Promise<void> {
    this.plays++
    if (!FakeAudio.allowed) return Promise.reject(Object.assign(new Error('no gesture'), { name: 'NotAllowedError' }))
    this.paused = false
    return Promise.resolve()
  }
  pause(): void { this.paused = true }
  removeAttribute(name: string): void { if (name === 'src') this.src = '' }
  load(): void {}
}

const listeners = new Map<string, () => void>()
const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('web music voice', () => {
  beforeEach(() => {
    vi.resetModules()
    FakeAudio.allowed = false
    FakeAudio.made = []
    listeners.clear()
    vi.stubGlobal('Audio', FakeAudio)
    vi.stubGlobal('window', { addEventListener: (type: string, listener: () => void) => listeners.set(type, listener) })
    vi.stubGlobal('URL', { createObjectURL: () => 'blob:track', revokeObjectURL: () => {} })
  })
  afterEach(() => vi.unstubAllGlobals())

  it('loops the track, waits quietly for the first tap, then plays', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, blob: async () => ({}) })))
    const { createMusicVoice } = await import('./music-voice.web.ts')
    const voice = createMusicVoice(8)!
    voice.setVolume(0.5)
    voice.play()
    await flush()
    await flush()
    const audio = FakeAudio.made[0]!
    expect(audio).toMatchObject({ loop: true, src: 'blob:track', volume: 0.5, paused: true })
    expect(audio.plays).toBeGreaterThan(0)
    expect(listeners.has('pointerdown')).toBe(true)
    FakeAudio.allowed = true
    listeners.get('pointerdown')!()
    await flush()
    expect(audio.paused).toBe(false)
  })

  it('falls back to the address when the track cannot be read whole, and is null without an address', async () => {
    FakeAudio.allowed = true
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 404 })))
    const { createMusicVoice } = await import('./music-voice.web.ts')
    expect(createMusicVoice(0)).toBeNull()
    const voice = createMusicVoice(5)!
    voice.play()
    await flush()
    await flush()
    expect(FakeAudio.made[0]).toMatchObject({ src: 'http://game/music/5.ogg', paused: false })
    voice.release()
    expect(FakeAudio.made[0]).toMatchObject({ src: '', paused: true })
  })
})
