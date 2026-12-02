import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { chooseTrack, FADE_MS, MusicDirector, type Voice } from './music-director.ts'

interface FakeVoice extends Voice {
  track: string
  volume: number
  playing: boolean
  released: boolean
}

function setup(make: (track: string) => boolean = () => true) {
  const made: FakeVoice[] = []
  const director = new MusicDirector((track) => {
    if (!make(track)) return null
    const voice: FakeVoice = {
      track, volume: -1, playing: false, released: false,
      setVolume(v) { this.volume = v },
      play() { this.playing = true },
      pause() { this.playing = false },
      release() { this.released = true }
    }
    made.push(voice)
    return voice
  })
  return { director, made }
}

describe('MusicDirector', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('starts the first track at once at the set volume, looping is the voice’s job', () => {
    const { director, made } = setup()
    director.setVolume(0.5)
    director.setTrack('08')
    expect(made).toHaveLength(1)
    expect(made[0]).toMatchObject({ track: '08', playing: true, volume: 0.5 })
  })

  it('crossfades to a new track and releases the old one when silent', () => {
    const { director, made } = setup()
    director.setVolume(1)
    director.setTrack('08')
    director.setTrack('05')
    const [old, next] = made as [FakeVoice, FakeVoice]
    expect(next.playing).toBe(true)
    expect(next.volume).toBe(0)
    vi.advanceTimersByTime(FADE_MS / 2)
    expect(old.volume).toBeCloseTo(0.5, 1)
    expect(next.volume).toBeCloseTo(0.5, 1)
    vi.advanceTimersByTime(FADE_MS)
    expect(old).toMatchObject({ released: true, playing: false })
    expect(next.volume).toBe(1)
    expect(director.tracks()).toEqual(['05'])
  })

  it('the same track again changes nothing; at most two voices during fast changes', () => {
    const { director, made } = setup()
    director.setVolume(1)
    director.setTrack('08')
    director.setTrack('08')
    expect(made).toHaveLength(1)
    director.setTrack('05')
    director.setTrack('26')
    expect(director.tracks()).toEqual(['05', '26'])
    expect(made[0]!.released).toBe(true)
  })

  it('volume 0 (sound or music off) pauses; volume back resumes the same voice', () => {
    const { director, made } = setup()
    director.setVolume(0.5)
    director.setTrack('08')
    director.setVolume(0)
    expect(made[0]!.playing).toBe(false)
    director.setVolume(0.3)
    expect(made).toHaveLength(1)
    expect(made[0]).toMatchObject({ playing: true, volume: 0.3 })
  })

  it('pauses in the background and resumes in front', () => {
    const { director, made } = setup()
    director.setVolume(0.5)
    director.setTrack('08')
    director.setActive(false)
    expect(made[0]!.playing).toBe(false)
    director.setTrack('05')
    expect(made).toHaveLength(2)
    expect(made[0]!.released).toBe(true)
    expect(made[1]!.playing).toBe(false)
    director.setActive(true)
    expect(made[1]).toMatchObject({ playing: true, volume: 0.5 })
  })

  it('a track without a file, or a voice that throws, is just silence', () => {
    const { director, made } = setup((track) => track !== 'missing')
    director.setVolume(1)
    director.setTrack('missing')
    expect(made).toHaveLength(0)
    const broken = new MusicDirector(() => { throw new Error('no audio') })
    expect(() => { broken.setVolume(1); broken.setTrack('08'); broken.setActive(false); broken.dispose() }).not.toThrow()
  })

  it('null fades the music out', () => {
    const { director, made } = setup()
    director.setVolume(1)
    director.setTrack('08')
    director.setTrack(null)
    vi.advanceTimersByTime(FADE_MS + 100)
    expect(made[0]!.released).toBe(true)
    expect(director.tracks()).toEqual([])
  })
})

describe('chooseTrack', () => {
  const trackOf = (map: string) => ({ prontera: '08', prt_fild08: '05' })[map] ?? null
  it('plays the login track on the title screen', () => {
    expect(chooseTrack({ onTitle: true, loginTrack: '01', maps: ['prontera'], trackOf, current: '08' })).toBe('01')
  })
  it('plays the first of the party’s maps that has music, else keeps the current track', () => {
    expect(chooseTrack({ onTitle: false, loginTrack: '01', maps: ['prt_fild08', null, 'prontera'], trackOf, current: null })).toBe('05')
    expect(chooseTrack({ onTitle: false, loginTrack: '01', maps: ['nowhere', 'prontera'], trackOf, current: null })).toBe('08')
    expect(chooseTrack({ onTitle: false, loginTrack: '01', maps: ['nowhere'], trackOf, current: '26' })).toBe('26')
    expect(chooseTrack({ onTitle: false, loginTrack: null, maps: [], trackOf, current: null })).toBeNull()
  })
})
