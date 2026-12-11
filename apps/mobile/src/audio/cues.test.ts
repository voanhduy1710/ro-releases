import type { GameData, GameEvent } from '@ro-idle/game-core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CueName } from '../data/asset-lookup.ts'
import type { FeedEntry } from '../store/feed.ts'
import type { AwayReport } from '../store/game-store.ts'
import { DEFAULT_AUDIO, type AudioPreferences } from './audio-settings.ts'
import { createCueListener, cueFor, CueGate, CUE_GAP_MS, type CueStoreView } from './cues.ts'

vi.mock('../render/asset-uri.ts', () => ({ assetUri: (source: unknown) => (source === 0 ? null : `http://game/sound/${String(source)}.wav`) }))

const data = { item: (id: number) => (id === 4001 ? { id, type: 'Card' } : id === 909 ? { id, type: 'Etc' } : undefined) } as unknown as GameData

const levelUp = (atMs = 0): GameEvent => ({ kind: 'levelUp', atMs, characterId: 'c1', baseLevel: 2, jobLevel: 1 }) as GameEvent
const drop = (itemId: number): GameEvent => ({ kind: 'drop', atMs: 0, partyId: 'p1', mobId: 1002, itemId, amount: 1, pieceId: null }) as GameEvent
const wiped: GameEvent = { kind: 'partyWiped', atMs: 0, partyId: 'p1', town: 'prontera', wipeStreak: 1 } as GameEvent
const jobChanged: GameEvent = { kind: 'jobChanged', atMs: 0, characterId: 'c1', job: 'Swordman' } as GameEvent

describe('cueFor', () => {
  it('maps the four events to their cues and nothing else', () => {
    expect(cueFor(levelUp(), data)).toBe('levelUp')
    expect(cueFor(drop(4001), data)).toBe('cardDrop')
    expect(cueFor(drop(909), data)).toBeNull()
    expect(cueFor(drop(123456), data)).toBeNull()
    expect(cueFor(wiped, data)).toBe('wipe')
    expect(cueFor(jobChanged, data)).toBe('jobDone')
    expect(cueFor({ kind: 'sat', atMs: 0 } as unknown as GameEvent, data)).toBeNull()
  })
})

describe('CueGate', () => {
  it('lets one cue of a kind through per 2,000 ms', () => {
    const gate = new CueGate()
    expect(CUE_GAP_MS).toBe(2000)
    expect(gate.allow('levelUp', 1000)).toBe(true)
    expect(gate.allow('levelUp', 1500)).toBe(false)
    expect(gate.allow('cardDrop', 1500)).toBe(true)
    expect(gate.allow('levelUp', 2999)).toBe(false)
    expect(gate.allow('levelUp', 3000)).toBe(true)
  })
})

/** A stand-in for the game store's slices the listener reads; `push` adds events as one `step` would. */
function fakeStore() {
  let view: CueStoreView = { feed: [], eventCount: 0, away: null, data, state: { characters: { c1: { baseLevel: 1 } } } }
  return {
    get: () => view,
    push(events: GameEvent[]) {
      const added = events.map((event, at): FeedEntry => ({ seq: view.eventCount + 1 + at, atMs: event.atMs, event }))
      view = { ...view, feed: [...view.feed, ...added].slice(-200), eventCount: view.eventCount + events.length }
    },
    setAway(away: AwayReport | null) {
      view = { ...view, away }
    },
    setBaseLevel(baseLevel: number) {
      view = { ...view, state: { characters: { c1: { baseLevel } } } }
    }
  }
}

describe('createCueListener', () => {
  let prefs: AudioPreferences
  let now: number
  let played: { cue: CueName; volume: number }[]
  let vibrated: CueName[]
  const make = (play: (cue: CueName, volume: number) => void = (cue, volume) => played.push({ cue, volume })) =>
    createCueListener({ play, vibrate: (cue) => vibrated.push(cue), prefs: () => prefs, nowMs: () => now })

  beforeEach(() => {
    prefs = { ...DEFAULT_AUDIO, musicVolume: 0.4 }
    now = 10_000
    played = []
    vibrated = []
  })

  it('plays 300 level ups in one tick as one cue, at the music volume', () => {
    const store = fakeStore()
    const listen = make()
    listen(store.get())
    store.push(Array.from({ length: 300 }, (_, at) => levelUp(at)))
    listen(store.get())
    expect(played).toEqual([{ cue: 'levelUp', volume: 0.4 }])
    expect(vibrated).toEqual(['levelUp'])
  })

  it('plays each kind once and again after the gap', () => {
    const store = fakeStore()
    const listen = make()
    listen(store.get())
    store.push([drop(4001), drop(909), wiped, jobChanged, drop(4001)])
    listen(store.get())
    expect(played.map((entry) => entry.cue)).toEqual(['cardDrop', 'wipe', 'jobDone'])
    expect(vibrated).toEqual(['jobDone'])
    now += 2000
    store.push([drop(4001)])
    listen(store.get())
    expect(played.map((entry) => entry.cue)).toEqual(['cardDrop', 'wipe', 'jobDone', 'cardDrop'])
  })

  it('plays nothing for events already in the feed when it starts', () => {
    const store = fakeStore()
    store.push([levelUp()])
    const listen = make()
    listen(store.get())
    listen(store.get())
    expect(played).toEqual([])
  })

  it('plays nothing with sound off, even with music on', () => {
    prefs = { sound: false, music: true, musicVolume: 0.5 }
    const store = fakeStore()
    const listen = make()
    listen(store.get())
    store.push([levelUp(), drop(4001), wiped, jobChanged])
    listen(store.get())
    expect(played).toEqual([])
    expect(vibrated).toEqual([])
  })

  it('still plays with music off but sound on', () => {
    prefs = { sound: true, music: false, musicVolume: 0.5 }
    const store = fakeStore()
    const listen = make()
    listen(store.get())
    store.push([levelUp()])
    listen(store.get())
    expect(played).toEqual([{ cue: 'levelUp', volume: 0.5 }])
  })

  it('plays nothing while the Welcome back sheet is open, done or not, until Continue', () => {
    const store = fakeStore()
    const listen = make()
    listen(store.get())
    store.setAway({ awayMs: 8 * 3600_000, coveredMs: 0, done: false })
    listen(store.get())
    for (let chunk = 0; chunk < 50; chunk++) {
      store.push([levelUp(), drop(4001), wiped, jobChanged])
      listen(store.get())
    }
    // The switch to done, then the burst of the next frame while the sheet is still up: heard by nobody.
    store.setAway({ awayMs: 8 * 3600_000, coveredMs: 8 * 3600_000, done: true })
    listen(store.get())
    store.push([levelUp(), drop(4001), wiped])
    listen(store.get())
    expect(played).toEqual([])
    // Continue closes the sheet; the update that closes it plays nothing either.
    store.push([wiped])
    store.setAway(null)
    listen(store.get())
    expect(played).toEqual([])
    // Play goes on as normal afterwards.
    now += 10_000
    store.push([wiped])
    listen(store.get())
    expect(played).toEqual([{ cue: 'wipe', volume: 0.4 }])
  })

  it('plays the level up cue and buzz only when the BASE level rose; a job-only level up is silent', () => {
    const store = fakeStore()
    store.setBaseLevel(5)
    const listen = make()
    listen(store.get())
    // Job level up: the event carries the unchanged base level.
    store.push([{ kind: 'levelUp', atMs: 0, characterId: 'c1', baseLevel: 5, jobLevel: 9 } as GameEvent])
    listen(store.get())
    expect(played).toEqual([])
    expect(vibrated).toEqual([])
    now += 3000
    store.push([{ kind: 'levelUp', atMs: 0, characterId: 'c1', baseLevel: 6, jobLevel: 9 } as GameEvent])
    store.setBaseLevel(6)
    listen(store.get())
    expect(played).toEqual([{ cue: 'levelUp', volume: 0.4 }])
    expect(vibrated).toEqual(['levelUp'])
    // The base level rose while the sheet was up (no events then): a job-only level up after is still silent.
    now += 3000
    store.setAway({ awayMs: 1, coveredMs: 1, done: true })
    store.setBaseLevel(20)
    listen(store.get())
    store.setAway(null)
    listen(store.get())
    store.push([{ kind: 'levelUp', atMs: 0, characterId: 'c1', baseLevel: 20, jobLevel: 10 } as GameEvent])
    listen(store.get())
    expect(played).toHaveLength(1)
  })

  it('does not throw when a cue cannot be played', () => {
    const store = fakeStore()
    const listen = make(() => {
      throw new Error('no such file')
    })
    listen(store.get())
    store.push([levelUp()])
    expect(() => listen(store.get())).not.toThrow()
  })
})

/** A stand-in `<audio>`: play() refuses with NotAllowedError until `allowed` is set, as a browser does before a tap. */
class FakeAudio {
  static allowed = false
  static made: FakeAudio[] = []
  src = ''
  preload = ''
  volume = 1
  currentTime = 0
  plays = 0
  constructor(src?: string) {
    this.src = src ?? ''
    FakeAudio.made.push(this)
  }
  play(): Promise<void> {
    this.plays++
    return FakeAudio.allowed ? Promise.resolve() : Promise.reject(Object.assign(new Error('no gesture'), { name: 'NotAllowedError' }))
  }
  pause(): void {}
  removeAttribute(name: string): void { if (name === 'src') this.src = '' }
  load(): void {}
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('web cue player', () => {
  beforeEach(() => {
    vi.resetModules()
    FakeAudio.allowed = false
    FakeAudio.made = []
    vi.stubGlobal('Audio', FakeAudio)
  })
  afterEach(() => vi.unstubAllGlobals())

  it('is silent without errors when a cue file is missing', async () => {
    const { createCuePlayer } = await import('./cue-player.web.ts')
    const player = createCuePlayer((cue) => (cue === 'levelUp' ? null : cue === 'wipe' ? 0 : 7))
    expect(() => player.play('levelUp', 0.5)).not.toThrow()
    expect(() => player.play('wipe', 0.5)).not.toThrow()
    expect(FakeAudio.made).toEqual([])
    player.release()
  })

  it('reuses one element per cue, plays at the volume, and stays quiet before a tap', async () => {
    const { createCuePlayer } = await import('./cue-player.web.ts')
    const player = createCuePlayer(() => 7)
    player.play('cardDrop', 0.3)
    await flush()
    FakeAudio.allowed = true
    player.play('cardDrop', 0.6)
    await flush()
    expect(FakeAudio.made).toHaveLength(1)
    expect(FakeAudio.made[0]!.src).toBe('http://game/sound/7.wav')
    expect(FakeAudio.made[0]!.volume).toBe(0.6)
    // One play per cue asked for: a refusal is not retried.
    expect(FakeAudio.made[0]!.plays).toBe(2)
    player.release()
    expect(FakeAudio.made[0]!.src).toBe('')
  })
})

describe('native cue player', () => {
  afterEach(() => {
    vi.doUnmock('expo-audio')
    vi.resetModules()
  })

  it('sets the audio mode itself, so cues mix with other apps in a build with no music', async () => {
    vi.resetModules()
    const setAudioModeAsync = vi.fn(() => Promise.resolve())
    vi.doMock('expo-audio', () => ({ setAudioModeAsync, createAudioPlayer: () => ({ play() {}, remove() {}, seekTo: () => Promise.resolve() }) }))
    const { createCuePlayer } = await import('./cue-player.ts')
    const player = createCuePlayer(() => 1)
    createCuePlayer(() => 1)
    expect(setAudioModeAsync).toHaveBeenCalledTimes(1)
    expect(setAudioModeAsync).toHaveBeenCalledWith(expect.objectContaining({ interruptionMode: 'mixWithOthers' }))
    player.release()
  })
})
