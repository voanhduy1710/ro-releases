import { afterEach, describe, expect, it, vi } from 'vitest'
import { createUpdateChecker, UPDATE_CHECK_INTERVAL_MS } from './update-checker.ts'
import type { UpdateCheck, UpdateSource } from './update-source.ts'

const available = (version = '0.2.0'): UpdateCheck => ({ kind: 'available', version, assetId: 1, sizeBytes: 100, notes: 'Changes' })
function rig(source: UpdateSource) {
  let clock = 1_000
  let stored: string | null = null
  const checker = createUpdateChecker({ source, installed: '0.1.0', nowMs: () => clock,
    read: async () => stored, write: async (text) => { stored = text },
    setTimer: (fn, ms) => setTimeout(fn, ms), clearTimer: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>) })
  return { checker, wait: (ms: number) => { clock += ms }, stored: () => stored }
}
afterEach(() => vi.useRealTimers())

describe('update checker', () => {
  it('checks every fresh startup even when the previous run checked recently, retaining dismissal', async () => {
    let calls = 0
    const checker = createUpdateChecker({
      source: { check: async () => { calls++; return available() } }, installed: '0.1.0', nowMs: () => 2_000,
      read: async () => JSON.stringify({ lastCheckedAt: 1_999, dismissed: '0.2.0' }), write: async () => {},
      setTimer: (fn, ms) => setTimeout(fn, ms), clearTimer: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>)
    })
    await checker.start()
    expect(calls).toBe(1)
    expect(checker.getSnapshot()).toMatchObject({ outcome: 'available', offered: false })
  })

  it('checks on start and after six hours on foreground, and the button bypasses the interval', async () => {
    let calls = 0
    const r = rig({ check: async () => { calls++; return { kind: 'current' } } })
    await r.checker.start()
    expect(calls).toBe(1)
    await r.checker.foreground()
    expect(calls).toBe(1)
    r.wait(UPDATE_CHECK_INTERVAL_MS)
    await r.checker.foreground()
    expect(calls).toBe(2)
    await r.checker.checkNow()
    expect(calls).toBe(3)
  })

  it('persists dismissal, suppresses that version, then offers a newer one', async () => {
    let result = available()
    const r = rig({ check: async () => result })
    await r.checker.start()
    expect(r.checker.getSnapshot().offered).toBe(true)
    await r.checker.dismiss('0.2.0')
    expect(r.stored()).toContain('0.2.0')
    await r.checker.checkNow()
    expect(r.checker.getSnapshot().offered).toBe(false)
    result = available('0.2.1')
    await r.checker.checkNow()
    expect(r.checker.getSnapshot().offered).toBe(true)
  })

  it.each(['token rejected', 'network unavailable'])('failed checks have status and no popup: %s', async (message) => {
    const r = rig({ check: async () => { throw new Error(message) } })
    await r.checker.start()
    expect(r.checker.getSnapshot()).toMatchObject({ outcome: 'failed', offered: false, message: `Update check failed: ${message}` })
  })

  it('times out after eight seconds even if the source ignores abort', async () => {
    vi.useFakeTimers()
    let seen: AbortSignal | undefined
    const r = rig({ check: async (_installed, signal) => { seen = signal; return new Promise(() => {}) } })
    const check = r.checker.start()
    await vi.advanceTimersByTimeAsync(8_000)
    await check
    expect(seen?.aborted).toBe(true)
    expect(r.checker.getSnapshot()).toMatchObject({ outcome: 'failed', offered: false, message: 'Update check failed: timed out' })
  })

  it('coalesces simultaneous requests and notifies subscribers', async () => {
    let calls = 0
    const r = rig({ check: async () => { calls++; return available() } })
    let notices = 0
    const off = r.checker.subscribe(() => { notices++ })
    await Promise.all([r.checker.checkNow(), r.checker.checkNow(), r.checker.start()])
    expect(calls).toBe(1)
    expect(notices).toBeGreaterThan(0)
    off()
  })
})
