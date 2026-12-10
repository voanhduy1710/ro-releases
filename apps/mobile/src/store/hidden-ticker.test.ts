import { advance, applyCommand } from '@ro-idle/game-core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getGameData } from '../data/game-data.ts'
import { createGameLoop } from './game-loop.ts'
import { createGameStore } from './game-store.ts'
import { createHiddenTicker, HIDDEN_SAVE_EVERY_MS, HIDDEN_TICK_MAX_MS, HIDDEN_TICK_MS } from './hidden-ticker.ts'

const data = getGameData()

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(1_000_000)
})
afterEach(() => vi.useRealTimers())

/** The app's wiring with fake timers: the real store over a spied engine, a frame loop, the ticker. */
function rig() {
  const advanceCalls: { ms: number; watch: readonly string[] | undefined }[] = []
  const store = createGameStore(data, 1, {
    advance: (state, gameData, ms, watch, options) => {
      advanceCalls.push({ ms, watch })
      return advance(state, gameData, ms, watch, options)
    },
    applyCommand
  })
  let canPlay = true
  let saves = 0
  const frames = new Map<number, () => void>()
  let nextFrame = 1
  const steps: number[] = []
  const gaps: number[] = []
  const loop = createGameLoop({
    nowMs: () => Date.now(),
    requestFrame: (callback) => {
      frames.set(nextFrame, callback)
      return nextFrame++
    },
    cancelFrame: (handle) => void frames.delete(handle),
    step: (ms) => void steps.push(ms),
    makeUpGap: async (gapMs) => void gaps.push(gapMs)
  })
  const ticker = createHiddenTicker({
    nowMs: () => Date.now(),
    setInterval: (callback, ms) => setInterval(callback, ms),
    clearInterval: (handle) => clearInterval(handle as ReturnType<typeof setInterval>),
    canPlay: () => canPlay,
    play: (ms) => void store.getState().stepUnwatched(ms),
    played: (ms) => loop.played(ms),
    dropped: () => loop.markOwed(),
    save: () => void (saves += 1)
  })
  const runFrame = (): void => {
    const [handle, callback] = [...frames.entries()][0] ?? []
    if (handle === undefined || callback === undefined) throw new Error('no frame asked for')
    frames.delete(handle)
    callback()
  }
  return { store, loop, ticker, advanceCalls, steps, gaps, runFrame, setCanPlay: (value: boolean) => void (canPlay = value), saves: () => saves }
}

describe('the game while the page is hidden', () => {
  it('three seconds hidden: advance is called three times, 1,000 ms each, with nobody watched', () => {
    const run = rig()
    const clockBefore = run.store.getState().state.clockMs
    run.ticker.start()
    vi.advanceTimersByTime(3_000)
    expect(run.advanceCalls).toEqual([
      { ms: HIDDEN_TICK_MS, watch: [] },
      { ms: HIDDEN_TICK_MS, watch: [] },
      { ms: HIDDEN_TICK_MS, watch: [] }
    ])
    expect(run.store.getState().state.clockMs).toBe(clockBefore + 3_000)
    run.ticker.stop()
    vi.advanceTimersByTime(5_000)
    expect(run.advanceCalls).toHaveLength(3)
  })

  it('the time played while hidden is not played again by the frame loop when the page is shown', () => {
    const run = rig()
    run.loop.start()
    run.runFrame()
    // Hidden: the frame loop stops, the ticker plays 10 s.
    run.loop.stop()
    run.ticker.start()
    vi.advanceTimersByTime(10_000)
    // Shown again 100 ms after the last tick.
    vi.advanceTimersByTime(100)
    run.ticker.stop()
    run.loop.start()
    run.runFrame()
    expect(run.gaps).toEqual([])
    expect(run.steps.at(-1)).toBe(100)
  })

  it('while the game may not be played (loading, time away) the time waits, and a frozen page goes to the loop', () => {
    const run = rig()
    run.setCanPlay(false)
    run.ticker.start()
    vi.advanceTimersByTime(2_000)
    expect(run.advanceCalls).toEqual([])
    run.setCanPlay(true)
    vi.advanceTimersByTime(1_000)
    // The 2 s that went by while it could not be played belong to whatever held it (a catch-up makes them up).
    expect(run.advanceCalls).toEqual([{ ms: 1_000, watch: [] }])
    // The PC slept: the next tick comes far too late, and that time is left alone.
    vi.setSystemTime(Date.now() + HIDDEN_TICK_MAX_MS + 1)
    vi.advanceTimersByTime(1_000)
    expect(run.advanceCalls).toHaveLength(1)
    vi.advanceTimersByTime(1_000)
    expect(run.advanceCalls).toHaveLength(2)
  })

  it('a long catch-up while hidden: the time it made up is not played again once it is done', () => {
    const run = rig()
    run.ticker.start()
    const startedAt = Date.now()
    // A catch-up (it makes up the real time that passes meanwhile itself) holds the game for 90 s.
    run.setCanPlay(false)
    vi.advanceTimersByTime(90_000)
    expect(run.advanceCalls).toEqual([])
    run.setCanPlay(true)
    vi.advanceTimersByTime(5_000)
    const played = run.advanceCalls.reduce((sum, call) => sum + call.ms, 0)
    // Only the 5 s after the catch-up are played here; the 90 s are the catch-up's.
    expect(played).toBe(5_000)
    expect(played + 90_000).toBe(Date.now() - startedAt)
  })

  it('stepUnwatched returns the summary events and leaves the feed alone', () => {
    const run = rig()
    expect(run.store.getState().stepUnwatched(0)).toEqual([])
    expect(Array.isArray(run.store.getState().stepUnwatched(500))).toBe(true)
    expect(run.store.getState().feed).toEqual([])
  })

  it('the PC slept while hidden: the loop owes that time (nothing may save) until a frame has made it up', () => {
    const run = rig()
    run.loop.start()
    run.runFrame()
    run.loop.stop()
    run.ticker.start()
    vi.advanceTimersByTime(5_000)
    expect(run.loop.owesTime()).toBe(false)
    // Asleep for an hour: the next tick comes an hour late and is not played.
    vi.setSystemTime(Date.now() + 3_600_000)
    vi.advanceTimersByTime(1_000)
    expect(run.loop.owesTime()).toBe(true)
    // Ticks after the wake-up play on, and the loop still owes the hour.
    vi.advanceTimersByTime(3_000)
    expect(run.advanceCalls.at(-1)).toEqual({ ms: 1_000, watch: [] })
    expect(run.loop.owesTime()).toBe(true)
    // Shown: the frame makes up the hour as time away, and from then on nothing is owed.
    run.ticker.stop()
    run.loop.start()
    run.runFrame()
    expect(run.gaps).toHaveLength(1)
    expect(run.gaps[0]).toBeGreaterThanOrEqual(3_600_000)
    expect(run.gaps[0]).toBeLessThan(3_602_000)
  })

  it('saves after every minute played while hidden', () => {
    const run = rig()
    run.ticker.start()
    vi.advanceTimersByTime(HIDDEN_SAVE_EVERY_MS - 1_000)
    expect(run.saves()).toBe(0)
    vi.advanceTimersByTime(1_000)
    expect(run.saves()).toBe(1)
    vi.advanceTimersByTime(HIDDEN_SAVE_EVERY_MS)
    expect(run.saves()).toBe(2)
  })

  it('played() clears an owed mark once the game is within a frame of now', () => {
    const run = rig()
    run.loop.start()
    run.runFrame()
    run.loop.markOwed()
    expect(run.loop.owesTime()).toBe(true)
    vi.advanceTimersByTime(100)
    run.loop.played(100)
    expect(run.loop.owesTime()).toBe(false)
  })
})
