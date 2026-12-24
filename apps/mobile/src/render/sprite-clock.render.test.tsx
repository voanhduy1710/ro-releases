// @vitest-environment happy-dom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { useClockOrigin } from './sprite-clock.ts'

afterEach(() => { cleanup(); vi.useRealTimers() })

it('counts from the first drawn frame, not from the mount: a late first frame leaves no lasting delay', () => {
  vi.useFakeTimers()
  const clock = { value: 0 }
  const from = performance.now()
  const { result } = renderHook(() => useClockOrigin(clock))
  expect(result.current).toBeCloseTo(from, 0)
  // The first frame comes 130 ms after the mount, and the clock starts at zero only then.
  act(() => { vi.advanceTimersByTime(130) })
  act(() => { clock.value = 16; vi.advanceTimersByTime(17) })
  expect(Math.abs(result.current + clock.value - performance.now())).toBeLessThanOrEqual(17)
  // Set once; it does not wander afterwards.
  const origin = result.current
  act(() => { clock.value = 500; vi.advanceTimersByTime(300) })
  expect(result.current).toBe(origin)
})
