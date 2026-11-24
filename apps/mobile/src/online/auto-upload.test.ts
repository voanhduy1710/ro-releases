import { tuning } from '@ro-idle/game-core'
import { describe, expect, it } from 'vitest'
import { createAutoUpload, ONLINE_AUTOSAVE_INTERVAL_MS } from './auto-upload.ts'

function harness(upload: () => Promise<void>) {
  let clock = 0
  let next = 1
  const timers = new Map<number, { at: number; callback: () => void }>()
  const auto = createAutoUpload({
    upload,
    setTimer: (callback, ms) => {
      timers.set(next, { at: clock + ms, callback })
      return next++
    },
    clearTimer: (handle) => void timers.delete(handle as number)
  })
  return {
    auto,
    timers,
    async advance(ms: number) {
      clock += ms
      for (const [handle, timer] of [...timers]) {
        if (timer.at > clock) continue
        timers.delete(handle)
        timer.callback()
      }
      for (let turn = 0; turn < 20; turn++) await Promise.resolve()
    }
  }
}

describe('automatic upload', () => {
  it('runs every 20 minutes (tuning.onlineAutosaveIntervalMs) while in front, and again after a failure', async () => {
    expect(ONLINE_AUTOSAVE_INTERVAL_MS).toBe(1_200_000)
    expect(tuning.onlineAutosaveIntervalMs).toBe(1_200_000)
    let calls = 0
    const h = harness(async () => {
      calls += 1
      if (calls === 1) throw new Error('no network')
    })
    h.auto.start()
    await h.advance(1_199_999)
    expect(calls).toBe(0)
    await h.advance(1)
    expect(calls).toBe(1)
    await h.advance(1_200_000)
    expect(calls).toBe(2)
    h.auto.stop()
    await h.advance(5_000_000)
    expect(calls).toBe(2)
  })

  it('uploads once when the app leaves the front, and stops the timer', async () => {
    let calls = 0
    const h = harness(async () => void (calls += 1))
    h.auto.start()
    await h.auto.background()
    expect(calls).toBe(1)
    await h.advance(5_000_000)
    expect(calls).toBe(1)
  })

  it('on quit waits for the upload at most 2 s, inside the 3 s flush of the shell (review M3)', async () => {
    const h = harness(() => new Promise<void>(() => {}))
    let quit = false
    void h.auto.quit().then(() => void (quit = true))
    await h.advance(1_999)
    expect(quit).toBe(false)
    await h.advance(1)
    expect(quit).toBe(true)
  })

  it('on quit returns as soon as a quick upload is done', async () => {
    let calls = 0
    const h = harness(async () => void (calls += 1))
    await h.auto.quit()
    expect(calls).toBe(1)
    expect(h.timers.size).toBe(0)
  })
})
