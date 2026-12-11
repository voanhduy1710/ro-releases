// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ToastHost } from './Toast.tsx'
import { hideToast, showToast, toastStore } from './toast-store.ts'

vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }))
vi.mock('./preferences.ts', () => ({ useVisualPreferences: () => ({ reduceAnimations: true, damageNumbers: true }) }))
afterEach(() => { cleanup(); hideToast() })

describe('ToastHost', () => {
  it('renders no toast without a toast, only the empty status region', () => {
    render(<ToastHost />)
    expect(screen.queryByTestId('toast')).toBeNull()
  })
  it('shows the text in a polite live region and hides on tap', () => {
    render(<ToastHost />)
    act(() => showToast('Sold 233 items for 2,634 z', 'good'))
    expect(screen.getByText('Sold 233 items for 2,634 z')).toBeTruthy()
    expect(screen.getByRole('status').getAttribute('aria-live')).toBe('polite')
    fireEvent.click(screen.getByTestId('toast'))
    expect(toastStore.getState().current).toBeNull()
    expect(screen.queryByTestId('toast')).toBeNull()
  })
})
