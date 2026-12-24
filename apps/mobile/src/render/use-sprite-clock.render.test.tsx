// @vitest-environment happy-dom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

type Frame = { timestamp: number; timeSincePreviousFrame: number | null; timeSinceFirstFrame: number }
const frames = vi.hoisted(() => ({ run: null as null | ((info: unknown) => void) }))
vi.mock('react-native-reanimated', async () => {
  const { useRef } = await import('react')
  return {
    useSharedValue: (value: number) => useRef({ value }).current,
    useFrameCallback: (callback: (info: unknown) => void) => { frames.run = callback }
  }
})
import { useSpriteClock } from './use-sprite-clock.ts'

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { cleanup(); vi.useRealTimers() })

/**
 * Plays display frames as a browser does: the callback of a frame runs `late` ms after the frame's own time, and
 * nothing else runs meanwhile. `base` is how far the frames' time is from `performance.now()` (another clock on a phone).
 */
function player(base: number) {
  let first: number | null = null
  return (sinceLast: number, late: number): number => {
    act(() => { vi.advanceTimersByTime(sinceLast) })
    const timestamp = performance.now() + base
    first ??= timestamp
    const info: Frame = { timestamp, timeSincePreviousFrame: null, timeSinceFirstFrame: timestamp - first }
    act(() => { vi.advanceTimersByTime(late); frames.run!(info) })
    return timestamp
  }
}

it('shows the time of the frame itself, however long the first frames take', () => {
  const { result } = renderHook(() => useSpriteClock())
  const frame = player(0)
  // Slow first frames, as when a page opens: the first after 130 ms, then one of 160 ms that ends 150 ms late.
  for (const [gap, late] of [[130, 60], [160, 150], [17, 90], [17, 2], [17, 1], [17, 3]] as const) {
    frame(gap, late)
    expect(performance.now() - result.current.value).toBeCloseTo(late, 0)
  }
})

it('never jumps while it runs: from frame to frame it moves as far as the frames are apart', () => {
  const { result } = renderHook(() => useSpriteClock())
  const frame = player(0)
  let last = frame(130, 100)
  for (let at = 0; at < 200; at++) {
    const before = result.current.value
    const stamp = frame(at === 7 ? 120 : 17, at % 5)
    expect(result.current.value - before).toBeCloseTo(stamp - last, 5)
    last = stamp
  }
})

it('finds the time by itself where frames are counted on another clock, and gets there without a jump', () => {
  const { result } = renderHook(() => useSpriteClock())
  const frame = player(7_000_000)
  frame(130, 60)
  frame(160, 150)
  for (let at = 0; at < 200; at++) {
    const before = result.current.value
    frame(15, 2)
    const step = result.current.value - before
    expect(step).toBeGreaterThan(0)
    expect(step).toBeLessThan(500)
    if (at > 3) expect(Math.abs(step - 17)).toBeLessThanOrEqual(2.5)
  }
  expect(Math.abs(performance.now() - result.current.value)).toBeLessThanOrEqual(6)
})

it.each([['the page clock', 0], ['another clock', 7_000_000]])(
  'is on time soon after a canvas is first drawn long after its mount, in a page that was hidden (%s)', (_name, base) => {
    const { result } = renderHook(() => useSpriteClock())
    const frame = player(base)
    act(() => { vi.advanceTimersByTime(85_000) })
    // Shown again: slow first frames, then the usual ones.
    frame(130, 60)
    frame(160, 150)
    for (let at = 0; at < 4; at++) frame(15, 2)
    expect(Math.abs(performance.now() - result.current.value)).toBeLessThan(200)
    for (let at = 0; at < 100; at++) {
      const before = result.current.value
      frame(15, 2)
      expect(Math.abs(result.current.value - before - 17)).toBeLessThanOrEqual(2.5)
    }
    expect(Math.abs(performance.now() - result.current.value)).toBeLessThanOrEqual(6)
  })
