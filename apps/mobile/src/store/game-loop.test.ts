import { describe, expect, it } from 'vitest'
import { createGameLoop } from './game-loop.ts'

/** A loop on a clock and a frame queue that only the test moves. */
function rig() {
  let clock = 10_000
  let nextHandle = 1
  const queue = new Map<number, () => void>()
  const steps: number[] = []
  const gaps: number[] = []
  let finishGap: (() => void) | null = null
  const loop = createGameLoop({
    nowMs: () => clock,
    requestFrame: (callback) => {
      queue.set(nextHandle, callback)
      return nextHandle++
    },
    cancelFrame: (handle) => void queue.delete(handle),
    step: (dtMs) => void steps.push(dtMs),
    makeUpGap: (gapMs) => {
      gaps.push(gapMs)
      return new Promise<void>((resolve) => (finishGap = resolve))
    }
  })
  return {
    loop,
    steps,
    gaps,
    pending: () => queue.size,
    /** Moves the clock, then runs the frame that was asked for. */
    frameAfter(ms: number): void {
      clock += ms
      const [handle, callback] = [...queue.entries()][0] ?? []
      if (handle === undefined || callback === undefined) throw new Error('no frame was asked for')
      queue.delete(handle)
      callback()
    },
    setClock: (ms: number) => void (clock = ms),
    clock: () => clock,
    async finishGap(): Promise<void> {
      finishGap?.()
      await Promise.resolve()
      await Promise.resolve()
    }
  }
}

const sum = (values: number[]): number => values.reduce((total, value) => total + value, 0)

describe('game loop', () => {
  it('hands each frame the real time since the frame before', () => {
    const r = rig()
    r.loop.start()
    for (const ms of [16, 17, 16, 33, 120]) r.frameAfter(ms)
    expect(r.steps).toEqual([16, 17, 16, 33, 120])
  })

  it('plays the same total time at 60 and at 20 frames a second', () => {
    const fast = rig()
    fast.loop.start()
    for (let frame = 0; frame < 600; frame++) fast.frameAfter(frame % 3 === 0 ? 16 : 17)
    const slow = rig()
    slow.loop.start()
    for (let frame = 0; frame < 200; frame++) slow.frameAfter(50)
    expect(sum(fast.steps)).toBe(fast.clock() - 10_000)
    expect(sum(slow.steps)).toBe(slow.clock() - 10_000)
    expect(sum(fast.steps)).toBe(10_000)
    expect(sum(slow.steps)).toBe(10_000)
  })

  it('asks for one frame at a time, however often it is started', () => {
    const r = rig()
    r.loop.start()
    r.loop.start()
    expect(r.pending()).toBe(1)
    r.frameAfter(16)
    expect(r.pending()).toBe(1)
  })

  it('steps by 0 when the clock was set back, and carries on from the new time', () => {
    const r = rig()
    r.loop.start()
    r.frameAfter(16)
    r.setClock(4_000)
    r.frameAfter(0)
    r.frameAfter(16)
    expect(r.steps).toEqual([16, 0, 16])
    expect(r.gaps).toEqual([])
  })

  it('sends a frozen frame to the catch-up path, not to one giant step', () => {
    const r = rig()
    r.loop.start()
    r.frameAfter(16)
    r.frameAfter(9_000)
    expect(r.steps).toEqual([16])
    expect(r.gaps).toEqual([9_000])
  })

  it('asks for no frame while a gap is made up, then plays the time that took', async () => {
    const r = rig()
    r.loop.start()
    r.frameAfter(60_000)
    expect(r.pending()).toBe(0)
    r.loop.start()
    expect(r.pending()).toBe(0)
    await r.finishGap()
    expect(r.pending()).toBe(1)
    r.frameAfter(40)
    expect(r.steps).toEqual([40])
  })

  it('stopped, it asks for nothing; started again, the time stopped is one gap', async () => {
    const r = rig()
    r.loop.start()
    r.frameAfter(16)
    r.loop.stop()
    expect(r.pending()).toBe(0)
    r.setClock(r.clock() + 120_000)
    r.loop.start()
    r.frameAfter(10)
    expect(r.gaps).toEqual([120_010])
    expect(r.steps).toEqual([16])
  })

  it('does not go on after a gap when it was stopped meanwhile', async () => {
    const r = rig()
    r.loop.start()
    r.frameAfter(60_000)
    r.loop.stop()
    await r.finishGap()
    expect(r.pending()).toBe(0)
  })

  it('owed time (a loaded save) reaches the next frame as its gap, on top of the frame time', () => {
    const r = rig()
    r.loop.start()
    r.frameAfter(16)
    r.loop.owe(3_600_000)
    r.frameAfter(16)
    expect(r.steps).toEqual([16])
    expect(r.gaps).toEqual([3_600_016])
  })

  it('owes nothing for a save from the future (the clock was set back)', () => {
    const r = rig()
    r.loop.start()
    r.loop.owe(-5_000)
    r.loop.owe(0)
    r.frameAfter(16)
    expect(r.steps).toEqual([16])
    expect(r.gaps).toEqual([])
  })

  it('keeps time owed before the loop has started', () => {
    const early = rig()
    early.loop.owe(90_000)
    early.loop.start()
    early.frameAfter(16)
    expect(early.gaps).toEqual([90_016])
  })

  it('owes time from an owe until the gap has been made up (stage 7: uploads wait for it)', async () => {
    const r = rig()
    r.loop.start()
    r.frameAfter(16)
    expect(r.loop.owesTime()).toBe(false)
    r.loop.owe(3_600_000)
    expect(r.loop.owesTime()).toBe(true)
    r.frameAfter(16)
    expect(r.gaps.length).toBe(1)
    expect(r.loop.owesTime()).toBe(true)
    await r.finishGap()
    expect(r.loop.owesTime()).toBe(false)
  })
})

