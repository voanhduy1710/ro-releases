import { createNewGame, type GameState } from '@ro-idle/game-core'
import { describe, expect, it } from 'vitest'
import { AUTOSAVE_INTERVAL_MS, createSaver, type SaveResult } from './autosave.ts'

const game = (n: number): GameState => ({ ...createNewGame(1), clockMs: n })

/** A saver on a clock, timers and a write that only the test moves. */
function rig() {
  let clock = 1_000_000
  let state = game(1)
  let held: string | null = null
  const timers = new Map<number, { at: number; callback: () => void }>()
  let nextTimer = 1
  /** Every write started: what it saved, and how to finish it. */
  const writes: { n: number; at: number; mode: string; finish(): void; fail(): void }[] = []
  const results: SaveResult[] = []
  let writesRunning = 0
  let mostAtOnce = 0

  const saver = createSaver({
    write: (saving, at, mode) =>
      new Promise<string>((resolve, reject) => {
        writesRunning++
        mostAtOnce = Math.max(mostAtOnce, writesRunning)
        const end = (settle: () => void) => () => {
          writesRunning--
          settle()
        }
        writes.push({ n: saving.clockMs, at, mode, finish: end(() => resolve(`text ${saving.clockMs}`)), fail: end(() => reject(new Error('disk full'))) })
      }),
    getState: () => state,
    heldBy: () => held,
    nowMs: () => clock,
    setTimer: (callback, ms) => {
      timers.set(nextTimer, { at: clock + ms, callback })
      return nextTimer++
    },
    clearTimer: (handle) => void timers.delete(handle as number),
    onResult: (result) => void results.push(result)
  })

  /** Lets promises that are ready run. */
  const settle = async (): Promise<void> => {
    for (let turn = 0; turn < 10; turn++) await Promise.resolve()
  }
  return {
    saver,
    writes,
    results,
    timers,
    mostAtOnce: () => mostAtOnce,
    state: () => state,
    play: (n: number) => void (state = game(n)),
    hold: (why: string | null) => void (held = why),
    settle,
    /** Moves the clock and runs the timers that came due. */
    async wait(ms: number): Promise<void> {
      clock += ms
      for (const [handle, timer] of [...timers]) {
        if (timer.at > clock) continue
        timers.delete(handle)
        timer.callback()
      }
      await settle()
    },
    /** Finishes the write under way. */
    async finish(): Promise<void> {
      writes.at(-1)?.finish()
      await settle()
    }
  }
}

describe('the automatic save', () => {
  it('saves a minute after coming to the front, and every minute after', async () => {
    const r = rig()
    r.saver.foreground()
    await r.wait(AUTOSAVE_INTERVAL_MS - 1)
    expect(r.writes).toHaveLength(0)
    await r.wait(1)
    expect(r.writes.map((write) => [write.n, write.at])).toEqual([[1, 1_060_000]])
    await r.finish()
    r.play(2)
    await r.wait(AUTOSAVE_INTERVAL_MS)
    expect(r.writes.map((write) => write.n)).toEqual([1, 2])
  })

  it('does not write a game that has not changed, and tries again a minute later', async () => {
    const r = rig()
    r.saver.foreground()
    await r.wait(AUTOSAVE_INTERVAL_MS)
    await r.finish()
    await r.wait(AUTOSAVE_INTERVAL_MS)
    expect(r.writes).toHaveLength(1)
    r.play(2)
    await r.wait(AUTOSAVE_INTERVAL_MS)
    expect(r.writes).toHaveLength(2)
  })

  it('counts the minute from the last save of any kind', async () => {
    const r = rig()
    r.saver.foreground()
    await r.wait(50_000)
    void r.saver.saveNow({ force: true })
    await r.settle()
    await r.finish()
    r.play(2)
    await r.wait(50_000)
    expect(r.writes).toHaveLength(1)
    await r.wait(10_000)
    expect(r.writes).toHaveLength(2)
  })

  it('stops in the background, after one last save, and starts again in front', async () => {
    const r = rig()
    r.saver.foreground()
    r.play(2)
    const last = r.saver.background()
    await r.settle()
    expect(r.writes.map((write) => write.n)).toEqual([2])
    await r.finish()
    expect(await last).toMatchObject({ kind: 'saved', atWallMs: 1_000_000 })
    expect(r.timers.size).toBe(0)
    // Leaving the front may be reported twice ("inactive", then "background"): the second finds nothing new.
    expect(await r.saver.background()).toEqual({ kind: 'unchanged' })
    r.play(3)
    await r.wait(10 * AUTOSAVE_INTERVAL_MS)
    expect(r.writes).toHaveLength(1)
    r.saver.foreground()
    await r.wait(AUTOSAVE_INTERVAL_MS)
    expect(r.writes.map((write) => write.n)).toEqual([2, 3])
  })

  it('leaves the game alone while saving is held, and keeps trying', async () => {
    const r = rig()
    r.saver.foreground()
    r.hold('Time away is still being worked out.')
    await r.wait(AUTOSAVE_INTERVAL_MS)
    expect(r.writes).toHaveLength(0)
    expect(await r.saver.saveNow({ force: true })).toEqual({ kind: 'notNow', why: 'Time away is still being worked out.' })
    r.hold(null)
    await r.wait(AUTOSAVE_INTERVAL_MS)
    expect(r.writes).toHaveLength(1)
  })

  it('reports a write that failed, and tries again a minute later', async () => {
    const r = rig()
    r.saver.foreground()
    await r.wait(AUTOSAVE_INTERVAL_MS)
    r.writes[0]?.fail()
    await r.settle()
    expect(r.results).toEqual([{ kind: 'failed', message: 'disk full' }])
    await r.wait(AUTOSAVE_INTERVAL_MS)
    expect(r.writes).toHaveLength(2)
  })
})

describe('one write at a time', () => {
  it('a save asked for during a write waits, and takes the game as it is when its turn comes', async () => {
    const r = rig()
    const first = r.saver.saveNow()
    await r.settle()
    r.play(2)
    const second = r.saver.saveNow()
    r.play(3)
    const third = r.saver.saveNow()
    r.play(4)
    await r.settle()
    expect(r.writes.map((write) => write.n)).toEqual([1])
    // The two that came in meanwhile share one write.
    expect(third).toBe(second)
    await r.finish()
    expect(await first).toMatchObject({ kind: 'saved', text: 'text 1' })
    expect(r.writes.map((write) => write.n)).toEqual([1, 4])
    await r.finish()
    expect(await second).toMatchObject({ kind: 'saved', text: 'text 4' })
    expect(r.mostAtOnce()).toBe(1)
  })

  it('a button press waiting behind a write is still written when nothing changed', async () => {
    const r = rig()
    void r.saver.saveNow()
    await r.settle()
    const pressed = r.saver.saveNow({ force: true })
    await r.finish()
    await r.finish()
    expect(await pressed).toMatchObject({ kind: 'saved' })
    expect(r.writes).toHaveLength(2)
  })

  it('a loaded game is not written back before it has been played on', async () => {
    const r = rig()
    r.saver.noteSaved(r.state())
    expect(await r.saver.background()).toEqual({ kind: 'unchanged' })
    expect(r.writes).toHaveLength(0)
    r.play(2)
    void r.saver.saveNow()
    await r.settle()
    expect(r.writes.map((write) => write.n)).toEqual([2])
  })
})

describe('replacing the game', () => {
  it('swaps the new game in only once it is written, and before a waiting save can run', async () => {
    const r = rig()
    const swaps: string[] = []
    void r.saver.saveNow()
    await r.settle()
    const replaced = r.saver.replaceWith(game(50), () => {
      swaps.push('swapped')
      r.play(50)
    })
    const after = r.saver.saveNow({ force: true })
    await r.finish()
    expect(r.writes.map((write) => [write.n, write.mode])).toEqual([[1, 'normal'], [50, 'replacing']])
    expect(swaps).toEqual([])
    await r.finish()
    expect(await replaced).toMatchObject({ kind: 'saved' })
    expect(swaps).toEqual(['swapped'])
    // The save that waited behind the replacement writes the new game, not the old one over it.
    expect(r.writes.map((write) => write.n)).toEqual([1, 50, 50])
    await r.finish()
    expect(await after).toMatchObject({ kind: 'saved', text: 'text 50' })
  })

  it('swaps nothing when the write fails', async () => {
    const r = rig()
    let swapped = false
    const replaced = r.saver.replaceWith(game(50), () => void (swapped = true))
    await r.settle()
    r.writes[0]?.fail()
    expect(await replaced).toEqual({ kind: 'failed', message: 'disk full' })
    expect(swapped).toBe(false)
  })
})
