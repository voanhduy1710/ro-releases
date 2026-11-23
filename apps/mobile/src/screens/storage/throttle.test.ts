// @vitest-environment happy-dom
import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createThrottle, useThrottled } from './throttle.ts'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('createThrottle', () => {
  it('runs the first poke at once, then at most once per interval, with one run at the end for what came in between', () => {
    const run = vi.fn()
    const throttle = createThrottle(1000, run)
    throttle.poke()
    expect(run).toHaveBeenCalledTimes(1)
    // Ten drops in the next 900 ms: nothing runs yet.
    for (let n = 0; n < 10; n++) {
      vi.advanceTimersByTime(90)
      throttle.poke()
    }
    expect(run).toHaveBeenCalledTimes(1)
    // One second after the first run, the drops are picked up in one go.
    vi.advanceTimersByTime(100)
    expect(run).toHaveBeenCalledTimes(2)
    // Quiet: nothing more runs.
    vi.advanceTimersByTime(5000)
    expect(run).toHaveBeenCalledTimes(2)
  })

  it('runs at once again after a quiet interval', () => {
    const run = vi.fn()
    const throttle = createThrottle(1000, run)
    throttle.poke()
    vi.advanceTimersByTime(1500)
    throttle.poke()
    expect(run).toHaveBeenCalledTimes(2)
  })

  it('a steady stream runs once per interval', () => {
    const run = vi.fn()
    const throttle = createThrottle(1000, run)
    for (let n = 0; n < 100; n++) {
      throttle.poke()
      vi.advanceTimersByTime(50)
    }
    // 5 seconds of pokes every 50 ms: the first at once, then one per second.
    expect(run.mock.calls.length).toBeGreaterThanOrEqual(5)
    expect(run.mock.calls.length).toBeLessThanOrEqual(6)
  })

  it('flush runs at once inside the interval and drops the waiting run', () => {
    const run = vi.fn()
    const throttle = createThrottle(1000, run)
    throttle.poke()
    throttle.poke()
    throttle.flush()
    expect(run).toHaveBeenCalledTimes(2)
    vi.advanceTimersByTime(2000)
    expect(run).toHaveBeenCalledTimes(2)
  })

  it('cancel drops the waiting run', () => {
    const run = vi.fn()
    const throttle = createThrottle(1000, run)
    throttle.poke()
    throttle.poke()
    throttle.cancel()
    vi.advanceTimersByTime(2000)
    expect(run).toHaveBeenCalledTimes(1)
  })
})

describe('useThrottled', () => {
  it('passes the first change at once, holds the next, and leaves no timer behind on unmount', () => {
    const hook = renderHook(({ value }) => useThrottled(value, 1000), { initialProps: { value: 1 } })
    hook.rerender({ value: 2 })
    expect(hook.result.current).toBe(2)
    hook.rerender({ value: 3 })
    expect(hook.result.current).toBe(2)
    expect(vi.getTimerCount()).toBe(1)
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    hook.unmount()
    expect(vi.getTimerCount()).toBe(0)
    vi.advanceTimersByTime(5000)
    expect(errors).not.toHaveBeenCalled()
    errors.mockRestore()
  })

  it('holds while inactive and catches up at once when active again', () => {
    const hook = renderHook(({ value, active }) => useThrottled(value, 1000, active), { initialProps: { value: 1, active: false } })
    hook.rerender({ value: 2, active: false })
    vi.advanceTimersByTime(5000)
    expect(hook.result.current).toBe(1)
    hook.rerender({ value: 2, active: true })
    expect(hook.result.current).toBe(2)
  })
})
