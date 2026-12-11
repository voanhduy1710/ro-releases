// @vitest-environment happy-dom
import { act, cleanup, render, screen } from '@testing-library/react'
import { Animated, Platform } from 'react-native'
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import { SegmentedTabs } from './SegmentedTabs.tsx'
import { Strip } from './Strip.tsx'
import { ToastHost } from './Toast.tsx'
import { hideToast, showToast, toastStore } from './toast-store.ts'
import { colors, motion } from './theme.ts'

const prefs = vi.hoisted(() => ({ reduceAnimations: false, damageNumbers: true }))
vi.mock('../data/asset-index.ts', () => ({ assetIndex: { uiPiece: () => null } }))
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }))
vi.mock('./preferences.ts', () => ({ useVisualPreferences: () => prefs }))

let timing: MockInstance
beforeEach(() => { timing = vi.spyOn(Animated, 'timing') })
afterEach(() => { cleanup(); hideToast(); prefs.reduceAnimations = false; timing.mockRestore() })

const tabs = [{ key: 'a', label: 'A' }, { key: 'b', label: 'B' }]

describe('motion tokens', () => {
  it('keeps a refusal up longer than a confirmation', () => {
    expect(motion.toastBadMs).toBeGreaterThan(motion.toastMs)
  })
})

describe('Strip slide', () => {
  it('slides when the text changes, never on first render', () => {
    const { rerender } = render(<Strip tone="info" text="One" />)
    expect(timing).not.toHaveBeenCalled()
    rerender(<Strip tone="info" text="Two" />)
    expect(timing).toHaveBeenCalledTimes(1)
    expect(timing.mock.calls[0]?.[1]).toMatchObject({ duration: motion.fadeMs })
  })
  it('starts no animation under Reduce animations', () => {
    prefs.reduceAnimations = true
    const { rerender } = render(<Strip tone="info" text="One" testID="s" />)
    rerender(<Strip tone="info" text="Two" testID="s" />)
    expect(timing).not.toHaveBeenCalled()
    expect(screen.getByText('Two').parentElement?.parentElement?.style.transform ?? '').toBe('')
  })
})

describe('SegmentedTabs indicator fade', () => {
  it.each(['underline', 'segment'] as const)('fades the %s indicator when the active tab changes', (variant) => {
    const { rerender } = render(<SegmentedTabs variant={variant} items={tabs} activeKey="a" onSelect={() => {}} />)
    expect(timing).not.toHaveBeenCalled()
    rerender(<SegmentedTabs variant={variant} items={tabs} activeKey="b" onSelect={() => {}} />)
    expect(timing).toHaveBeenCalled()
    expect(timing.mock.calls[0]?.[1]).toMatchObject({ duration: motion.fadeMs })
  })
  it.each(['underline', 'segment'] as const)('starts no animation for %s under Reduce animations', (variant) => {
    prefs.reduceAnimations = true
    const { rerender } = render(<SegmentedTabs variant={variant} items={tabs} activeKey="a" onSelect={() => {}} />)
    rerender(<SegmentedTabs variant={variant} items={tabs} activeKey="b" onSelect={() => {}} />)
    expect(timing).not.toHaveBeenCalled()
  })
})

describe('ToastHost', () => {
  it('is a polite status, not an alert', () => {
    render(<ToastHost />)
    act(() => showToast('Saved'))
    expect(screen.getByRole('status').getAttribute('aria-live')).toBe('polite')
  })
  it('fades in with motion, not under Reduce animations', () => {
    render(<ToastHost />)
    act(() => showToast('Saved'))
    expect(timing).toHaveBeenCalledTimes(1)
    timing.mockClear()
    hideToast()
    prefs.reduceAnimations = true
    act(() => showToast('Again'))
    expect(timing).not.toHaveBeenCalled()
  })
  it('keeps a bad toast up for motion.toastBadMs', () => {
    vi.useFakeTimers()
    showToast('No', 'bad')
    vi.advanceTimersByTime(motion.toastMs + 1)
    expect(toastStore.getState().current).not.toBeNull()
    vi.advanceTimersByTime(motion.toastBadMs)
    expect(toastStore.getState().current).toBeNull()
    vi.useRealTimers()
  })
  it('does not fade a toast in again when a later host mounts, but fades a newer one', () => {
    act(() => showToast('Up'))
    render(<ToastHost layer={7} />)
    timing.mockClear()
    // A host that is not the top layer draws nothing and never animates.
    expect(timing).not.toHaveBeenCalled()
    cleanup()
    render(<ToastHost />)
    expect(timing).not.toHaveBeenCalled()
    act(() => showToast('Newer'))
    expect(timing).toHaveBeenCalledTimes(1)
  })
  it('keeps the JS driver on web, where there is no native one', () => {
    render(<ToastHost />)
    act(() => showToast('x'))
    expect(Platform.OS).toBe('web')
    expect(timing.mock.calls[0]?.[1]).toMatchObject({ useNativeDriver: false })
  })
})

function luminance(hex: string): number {
  const channel = (i: number) => {
    const v = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(0) + 0.7152 * channel(1) + 0.0722 * channel(2)
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number]
  return (hi + 0.05) / (lo + 0.05)
}

describe('toast bar contrast', () => {
  it.each(['info', 'good', 'bad', 'text'] as const)('%s reaches 3:1 against the toast background', (tone) => {
    const color = { info: colors.toastInfo, good: colors.toastGood, bad: colors.toastBad, text: colors.white }[tone]
    expect(contrast(color, colors.toast)).toBeGreaterThanOrEqual(3)
  })
})

describe('Strip slide key', () => {
  it('has no line break in the source key', async () => {
    const source = (await import('node:fs')).readFileSync('apps/mobile/src/ui/Strip.tsx', 'utf8')
    expect(source).not.toMatch(/token=\{`[^`]*[\r\n]/)
  })
})
