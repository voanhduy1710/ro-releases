// @vitest-environment happy-dom
import { act, cleanup, render, screen } from '@testing-library/react'
import { AccessibilityInfo, Platform } from 'react-native'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Sheet } from './Sheet.tsx'
import { Text } from './Text.tsx'
import { ToastHost } from './Toast.tsx'
import { hideToast, showToast } from './toast-store.ts'

vi.mock('../data/asset-index.ts', () => ({ assetIndex: { uiPiece: () => null } }))
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }))
vi.mock('./preferences.ts', () => ({ useVisualPreferences: () => ({ reduceAnimations: true, damageNumbers: true }) }))
afterEach(() => { cleanup(); hideToast(); vi.restoreAllMocks() })

describe('Toast screen-reader announcements', () => {
  it('keeps one empty status region that already exists when the toast arrives', () => {
    render(<ToastHost />)
    const region = screen.getByRole('status')
    expect(region.textContent).toBe('')
    expect(region.getAttribute('aria-live')).toBe('polite')
    act(() => showToast('x'))
    expect(screen.getByRole('status')).toBe(region)
    expect(region.textContent).toContain('x')
  })
  it('makes the visible toast a labelled button, not the live region', () => {
    render(<ToastHost />)
    act(() => showToast('x'))
    const toast = screen.getByTestId('toast')
    expect(toast.getAttribute('role')).toBe('button')
    expect(toast.getAttribute('aria-label')).toBe('x')
    expect(toast.getAttribute('aria-live')).toBeNull()
  })
  it('announces through the platform on iOS only, once per toast', () => {
    const announce = vi.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {})
    const os = Platform.OS
    ;(Platform as { OS: string }).OS = 'ios'
    try { act(() => showToast('x')) } finally { (Platform as { OS: string }).OS = os }
    expect(announce).toHaveBeenCalledTimes(1)
    expect(announce).toHaveBeenCalledWith('x')
  })
  it('does not call the native announcer on Android (its live region reads it)', () => {
    const announce = vi.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {})
    const os = Platform.OS
    ;(Platform as { OS: string }).OS = 'android'
    try { act(() => showToast('x')) } finally { (Platform as { OS: string }).OS = os }
    expect(announce).not.toHaveBeenCalled()
  })
  it('does not call the native announcer on web', () => {
    const announce = vi.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {})
    act(() => showToast('x'))
    expect(announce).not.toHaveBeenCalled()
  })
  it('shows the toast text in only one status region while a Sheet is open', () => {
    render(<><ToastHost /><Sheet visible title="T" onRequestClose={() => {}}><Text>b</Text></Sheet></>)
    act(() => showToast('x'))
    const filled = screen.getAllByRole('status').filter((r) => r.textContent?.includes('x'))
    expect(filled).toHaveLength(1)
    expect(screen.getAllByTestId('toast')).toHaveLength(1)
  })
  it('announces a toast fired in the same act that closes a Sheet: the root region was already mounted', () => {
    const ui = (visible: boolean) => <><ToastHost /><Sheet visible={visible} title="T" onRequestClose={() => {}}><Text>b</Text></Sheet></>
    const { rerender } = render(ui(true))
    const before = screen.getAllByRole('status')
    expect(before.every((r) => r.textContent === '')).toBe(true)
    const root = before[0]!
    act(() => { showToast('on its way'); rerender(ui(false)) })
    const after = screen.getAllByRole('status')
    expect(after).toHaveLength(1)
    expect(after[0]).toBe(root)
    expect(root.textContent).toContain('on its way')
  })
})
