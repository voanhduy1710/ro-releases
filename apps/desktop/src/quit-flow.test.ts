import { describe, expect, it } from 'vitest'
import { createQuitFlow } from './quit-flow.ts'

function setup(flush: () => Promise<void>) {
  const timers: { fn: () => void; ms: number; cleared: boolean }[] = []
  let quits = 0
  let flushes = 0
  const flow = createQuitFlow({
    requestFlush: () => {
      flushes += 1
      return flush()
    },
    timeoutMs: 3000,
    quit: () => {
      quits += 1
    },
    setTimer: (fn, ms) => {
      const t = { fn, ms, cleared: false }
      timers.push(t)
      return t
    },
    clearTimer: (h) => {
      ;(h as { cleared: boolean }).cleared = true
    }
  })
  return { flow, timers, counts: () => ({ quits, flushes }) }
}
const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 0))

describe('quit flow', () => {
  it('close then before-quit: one flush, one quit, then everything allowed', async () => {
    const s = setup(() => Promise.resolve())
    expect(s.flow.onWindowClose()).toBe('prevent')
    expect(s.flow.onBeforeQuit()).toBe('prevent')
    await tick()
    expect(s.counts()).toEqual({ quits: 1, flushes: 1 })
    expect(s.flow.onBeforeQuit()).toBe('allow')
    expect(s.flow.onWindowClose()).toBe('allow')
    expect(s.counts()).toEqual({ quits: 1, flushes: 1 })
  })

  it('before-quit first', async () => {
    const s = setup(() => Promise.resolve())
    expect(s.flow.onBeforeQuit()).toBe('prevent')
    expect(s.flow.onWindowClose()).toBe('prevent')
    await tick()
    expect(s.counts()).toEqual({ quits: 1, flushes: 1 })
  })

  it('two closes inside the wait flush once', async () => {
    let resolve!: () => void
    const s = setup(() => new Promise<void>((r) => (resolve = r)))
    expect(s.flow.onWindowClose()).toBe('prevent')
    expect(s.flow.onWindowClose()).toBe('prevent')
    expect(s.counts()).toEqual({ quits: 0, flushes: 1 })
    resolve()
    await tick()
    expect(s.counts()).toEqual({ quits: 1, flushes: 1 })
    expect(s.timers[0]?.cleared).toBe(true)
  })

  it('quits when the flush rejects or throws', async () => {
    const s = setup(() => Promise.reject(new Error('x')))
    s.flow.onBeforeQuit()
    await tick()
    expect(s.counts()).toEqual({ quits: 1, flushes: 1 })
    const t = setup(() => {
      throw new Error('sync')
    })
    t.flow.onBeforeQuit()
    await tick()
    expect(t.counts()).toEqual({ quits: 1, flushes: 1 })
  })

  it('quits at 3000 ms when the flush never settles, once', async () => {
    const s = setup(() => new Promise<void>(() => undefined))
    s.flow.onWindowClose()
    expect(s.timers[0]?.ms).toBe(3000)
    expect(s.counts().quits).toBe(0)
    s.timers[0]?.fn()
    s.timers[0]?.fn()
    expect(s.counts()).toEqual({ quits: 1, flushes: 1 })
    expect(s.flow.onBeforeQuit()).toBe('allow')
  })

  it('markFlushed: the next quit goes through at once, with no second flush and no quit() of its own', () => {
    const { flow, counts } = setup(() => new Promise<void>(() => undefined))
    flow.markFlushed()
    expect(flow.onBeforeQuit()).toBe('allow')
    expect(flow.onWindowClose()).toBe('allow')
    expect(counts()).toEqual({ quits: 0, flushes: 0 })
  })

  it('markFlushed during a flush changes nothing', () => {
    const { flow, counts } = setup(() => new Promise<void>(() => undefined))
    expect(flow.onBeforeQuit()).toBe('prevent')
    flow.markFlushed()
    expect(flow.onBeforeQuit()).toBe('prevent')
    expect(counts().flushes).toBe(1)
  })
})
