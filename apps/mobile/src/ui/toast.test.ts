import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { hideToast, showToast, toastStore } from './toast-store.ts'
import { motion } from './theme.ts'

beforeEach(() => vi.useFakeTimers())
afterEach(() => { hideToast(); vi.useRealTimers() })

describe('toast store', () => {
  it('shows a toast, defaulting to info', () => {
    showToast('Sold 233 items for 2,634 z')
    expect(toastStore.getState().current).toMatchObject({ text: 'Sold 233 items for 2,634 z', tone: 'info' })
  })
  it('hides after motion.toastMs', () => {
    showToast('Hi', 'good')
    vi.advanceTimersByTime(motion.toastMs - 1)
    expect(toastStore.getState().current).not.toBeNull()
    vi.advanceTimersByTime(1)
    expect(toastStore.getState().current).toBeNull()
  })
  it('newest replaces older and restarts the timer', () => {
    showToast('one')
    vi.advanceTimersByTime(2000)
    showToast('two', 'info')
    const cur = toastStore.getState().current!
    expect(cur).toMatchObject({ text: 'two', tone: 'info' })
    vi.advanceTimersByTime(2000)
    expect(toastStore.getState().current?.text).toBe('two')
    vi.advanceTimersByTime(500)
    expect(toastStore.getState().current).toBeNull()
  })
  it('gives each toast a new id', () => {
    showToast('a'); const a = toastStore.getState().current!.id
    showToast('a'); expect(toastStore.getState().current!.id).not.toBe(a)
  })
})
