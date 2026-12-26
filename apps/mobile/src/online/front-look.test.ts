import { describe, expect, it } from 'vitest'
import { createFrontLook, LOOK_PAUSE_MS, LOOK_RETRY_MS, SLEEP_WATCH_MS, watchWindow, WINDOW_LEFT_MS } from './front-look.ts'
import type { LookResult } from './online-save.ts'

const MINUTE = 60_000

/** A clock, the timers on it and a server that answers `answer`; every look is noted with its time. */
function bench(answer: LookResult = 'answered') {
  let now = 1_000_000
  let lastId = 0
  const timers = new Map<number, { at: number; every?: number; run: () => void }>()
  const looks: number[] = []
  let answeredAt: number | null = now
  const state = { answer }
  const look = createFrontLook({
    look() {
      looks.push(now)
      if (state.answer === 'answered') answeredAt = now
      look.looked(state.answer)
    },
    answeredAtMs: () => answeredAt,
    nowMs: () => now,
    setTimer: (run, ms) => (timers.set(++lastId, { at: now + ms, run }), lastId),
    clearTimer: (id) => void timers.delete(id as number)
  })
  /** Time passes; what falls due runs at its moment. */
  const pass = (ms: number): void => {
    const until = now + ms
    for (;;) {
      const due = [...timers].filter(([, timer]) => timer.at <= until).sort((a, b) => a[1].at - b[1].at)[0]
      if (due === undefined) break
      now = Math.max(now, due[1].at)
      if (due[1].every === undefined) timers.delete(due[0])
      else due[1].at = now + due[1].every
      due[1].run()
    }
    now = until
  }
  return {
    look,
    looks,
    pass,
    state,
    timers,
    /** The PC sleeps: the clock goes on, no timer runs. */
    sleep: (ms: number) => void (now += ms),
    now: () => now,
    answeredNow: () => void (answeredAt = now),
    setInterval: (run: () => void, ms: number) => (timers.set(++lastId, { at: now + ms, every: ms, run }), lastId),
    clearInterval: (id: unknown) => void timers.delete(id as number)
  }
}

describe('when the app looks at the online save again', () => {
  it('back after a while: at once', () => {
    const b = bench()
    b.look.left()
    b.pass(10 * MINUTE)
    b.look.front()
    b.pass(0)
    expect(b.looks).toEqual([b.now()])
  })

  it('back within a minute of the last answer: once that minute is over, not lost and not twice', () => {
    const b = bench()
    for (let n = 0; n < 5; n++) {
      b.look.left()
      b.pass(4_000)
      b.look.front()
    }
    expect(b.looks).toEqual([])
    b.pass(10 * MINUTE)
    expect(b.looks).toHaveLength(1)
  })

  it('never more than once a minute, however often the app comes and goes', () => {
    const b = bench()
    for (let n = 0; n < 720; n++) {
      b.look.left()
      b.pass(2_500)
      b.look.front()
      b.pass(2_500)
    }
    expect(b.looks.length).toBeLessThanOrEqual(60)
    for (let at = 1; at < b.looks.length; at++) expect(b.looks[at]! - b.looks[at - 1]!).toBeGreaterThanOrEqual(LOOK_PAUSE_MS)
  })

  it('in front all the time: nothing is asked by itself', () => {
    const b = bench()
    b.look.looked('answered')
    b.pass(8 * 60 * MINUTE)
    expect(b.looks).toEqual([])
  })

  it('no answer at the start: asked again after longer and longer waits until one comes, then no more', () => {
    const b = bench('noAnswer')
    const start = b.now()
    b.look.looked('noAnswer')
    b.pass(60 * MINUTE)
    expect(b.looks.map((at) => at - start)).toEqual([1, 3, 8, 18, 38, 58].map((minutes) => minutes * MINUTE))
    b.state.answer = 'answered'
    b.pass(LOOK_RETRY_MS.at(-1)!)
    const count = b.looks.length
    b.pass(5 * 60 * MINUTE)
    expect(b.looks).toHaveLength(count)
  })

  it('the network comes back: asked at once, and only when an answer is owed', () => {
    const b = bench('noAnswer')
    b.look.networkBack()
    b.pass(0)
    expect(b.looks).toEqual([])
    b.look.looked('noAnswer')
    b.sleep(MINUTE)
    b.state.answer = 'answered'
    b.look.networkBack()
    b.pass(0)
    expect(b.looks).toEqual([b.now()])
  })

  it('nothing is asked while the app is not in front, also when an answer is owed', () => {
    const b = bench('noAnswer')
    b.look.looked('noAnswer')
    b.look.left()
    b.look.networkBack()
    b.pass(5 * 60 * MINUTE)
    expect(b.looks).toEqual([])
    b.look.front()
    b.pass(0)
    expect(b.looks).toHaveLength(1)
  })

  it('signed out in between: the waiting look ends', () => {
    const b = bench('notNow')
    b.look.looked('noAnswer')
    b.pass(60 * MINUTE)
    expect(b.looks).toHaveLength(1)
  })

  it('a clock set back does not put the look off', () => {
    const b = bench()
    b.sleep(-5 * 60 * MINUTE)
    b.look.front()
    b.pass(0)
    expect(b.looks).toHaveLength(1)
  })
})

describe('the window of the exe', () => {
  function windowBench() {
    const b = bench()
    const target = new EventTarget()
    const page = { shown: true }
    const end = watchWindow(target, b.look, { shown: () => page.shown, nowMs: b.now, setInterval: b.setInterval, clearInterval: b.clearInterval })
    return { ...b, page, end, fire: (type: string) => void target.dispatchEvent(new Event(type)) }
  }

  it('left open behind another window and used again: a look; a glance at another window: none', () => {
    const w = windowBench()
    w.fire('blur')
    w.pass(WINDOW_LEFT_MS - 1)
    w.fire('focus')
    w.pass(0)
    expect(w.looks).toEqual([])
    w.fire('blur')
    w.pass(WINDOW_LEFT_MS)
    w.fire('focus')
    w.pass(0)
    expect(w.looks).toHaveLength(1)
  })

  it('the PC sleeps with the window in front: a look when it wakes', () => {
    const w = windowBench()
    w.pass(5 * MINUTE)
    expect(w.looks).toEqual([])
    w.sleep(3 * 60 * MINUTE)
    w.pass(SLEEP_WATCH_MS)
    expect(w.looks).toHaveLength(1)
  })

  it('it sleeps minimised, or behind another window: the look waits until the window is back', () => {
    const w = windowBench()
    w.page.shown = false
    w.sleep(3 * 60 * MINUTE)
    w.pass(SLEEP_WATCH_MS)
    w.page.shown = true
    w.fire('blur')
    w.sleep(3 * 60 * MINUTE)
    w.pass(SLEEP_WATCH_MS)
    expect(w.looks).toEqual([])
    w.fire('focus')
    w.pass(0)
    expect(w.looks).toHaveLength(1)
  })

  it('the network comes back, and the watch ends with the page', () => {
    const w = windowBench()
    w.look.looked('noAnswer')
    w.sleep(MINUTE)
    w.fire('online')
    w.pass(0)
    expect(w.looks).toHaveLength(1)
    w.end()
    w.fire('blur')
    w.sleep(60 * MINUTE)
    w.fire('focus')
    w.pass(60 * MINUTE)
    expect(w.looks).toHaveLength(1)
  })
})
