// @vitest-environment happy-dom
import { useState } from 'react'
import { Animated } from 'react-native'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Button } from './Button.tsx'
import { Popup } from './Popup.tsx'
import { Sheet } from './Sheet.tsx'
import { Text } from './Text.tsx'
import { ToastHost } from './Toast.tsx'
import { hideToast, showToast } from './toast-store.ts'

const prefs = vi.hoisted(() => ({ reduceAnimations: false, damageNumbers: true }))
vi.mock('../data/asset-index.ts', () => ({ assetIndex: { uiPiece: () => null } }))
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 20, left: 0, right: 0 }) }))
vi.mock('./preferences.ts', () => ({ useVisualPreferences: () => prefs }))
afterEach(() => { cleanup(); hideToast(); prefs.reduceAnimations = false })

function open(props: Partial<Parameters<typeof Sheet>[0]> = {}) {
  const onRequestClose = vi.fn()
  render(
    <Sheet visible title="Choose a map" onRequestClose={onRequestClose} testID="sheet" footer={<Text>Footer note</Text>} {...props}>
      <Text>Body content</Text>
    </Sheet>
  )
  return onRequestClose
}

describe('Sheet', () => {
  it('renders nothing when not visible', () => {
    open({ visible: false })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('renders a dialog with its title and body', () => {
    open()
    const dialog = screen.getByRole('dialog', { name: 'Choose a map' })
    expect(dialog.textContent).toContain('Choose a map')
    expect(dialog.textContent).toContain('Body content')
  })

  it('closes from the Close button, the scrim and Escape', () => {
    const onRequestClose = open()
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(onRequestClose).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByTestId('sheet-scrim'))
    expect(onRequestClose).toHaveBeenCalledTimes(2)
    fireEvent.keyUp(document, { key: 'Escape' })
    expect(onRequestClose).toHaveBeenCalledTimes(3)
  })

  it('names Close once: the scrim is not a second Close button', () => {
    open()
    expect(screen.getAllByRole('button', { name: 'Close' })).toHaveLength(1)
  })

  it('stops listening for Escape once closed', () => {
    const onRequestClose = vi.fn()
    const { rerender } = render(<Sheet visible title="T" onRequestClose={onRequestClose}><Text>x</Text></Sheet>)
    rerender(<Sheet visible={false} title="T" onRequestClose={onRequestClose}><Text>x</Text></Sheet>)
    fireEvent.keyUp(document, { key: 'Escape' })
    expect(onRequestClose).not.toHaveBeenCalled()
  })

  it('leaves the Sheet open when Escape closes a Popup over it', () => {
    const closeSheet = vi.fn()
    function Picker() {
      const [confirm, setConfirm] = useState(false)
      return (
        <Sheet visible title="Pick a map" onRequestClose={closeSheet}>
          <Button label="Go" onPress={() => setConfirm(true)} />
          <Popup visible={confirm} title="Leave the fight?" onRequestClose={() => setConfirm(false)}><Text>Sure?</Text></Popup>
        </Sheet>
      )
    }
    render(<Picker />)
    fireEvent.click(screen.getByRole('button', { name: 'Go' }))
    expect(screen.getByText('Leave the fight?')).toBeTruthy()
    fireEvent.keyDown(document, { key: 'Escape' })
    fireEvent.keyUp(document, { key: 'Escape' })
    expect(screen.queryByText('Leave the fight?')).toBeNull()
    expect(closeSheet).not.toHaveBeenCalled()
    expect(screen.getByText('Pick a map')).toBeTruthy()
  })

  it('shows a toast fired while it is open above it, once', () => {
    const { rerender } = render(<><ToastHost /><Sheet visible title="Sell" onRequestClose={() => {}} testID="sheet"><Text>Body</Text></Sheet></>)
    act(() => showToast('Sold 3 items'))
    expect(screen.getAllByText('Sold 3 items')).toHaveLength(1)
    let node: Element | null = screen.getByText('Sold 3 items')
    while (node && node.parentElement !== document.body) node = node.parentElement
    expect(node?.contains(screen.getByTestId('sheet-panel'))).toBe(true)
    rerender(<><ToastHost /><Sheet visible={false} title="Sell" onRequestClose={() => {}} testID="sheet"><Text>Body</Text></Sheet></>)
    expect(screen.getAllByText('Sold 3 items')).toHaveLength(1)
  })

  it('shows a toast above a Popup opened over it, once', () => {
    render(<>
      <ToastHost />
      <Sheet visible title="Sell" onRequestClose={() => {}}><Text>Body</Text></Sheet>
      <Popup visible title="Sure?" onRequestClose={() => {}}><Text>Confirm body</Text></Popup>
    </>)
    act(() => showToast('Saved'))
    expect(screen.getAllByText('Saved')).toHaveLength(1)
    let node: Element | null = screen.getByText('Saved')
    while (node && node.parentElement !== document.body) node = node.parentElement
    expect(node?.textContent).toContain('Confirm body')
  })

  it('renders the footer outside the scrolling body', () => {
    open()
    const footer = screen.getByText('Footer note')
    const body = screen.getByTestId('sheet-body')
    expect(body.contains(screen.getByText('Body content'))).toBe(true)
    expect(body.contains(footer)).toBe(false)
  })

  it('slides in unless animations are reduced', () => {
    open()
    expect(String(screen.getByTestId('sheet-panel').style.transform)).toContain('translateY')
    cleanup()
    prefs.reduceAnimations = true
    open()
    expect(screen.getByTestId('sheet-panel').style.transform ?? '').toBe('')
  })
})

describe('Sheet closable and unloaded preferences', () => {
  it('hides the close button until closable is true', () => {
    const { rerender } = render(<Sheet visible title="T" onRequestClose={() => {}} closable={false}><Text>b</Text></Sheet>)
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull()
    rerender(<Sheet visible title="T" onRequestClose={() => {}} closable><Text>b</Text></Sheet>)
    expect(screen.getByRole('button', { name: 'Close' })).toBeTruthy()
  })
  it('ignores scrim, Escape and Modal close requests while not closable', () => {
    const onRequestClose = open({ closable: false })
    fireEvent.click(screen.getByTestId('sheet-scrim'))
    fireEvent.keyUp(document, { key: 'Escape' })
    expect(onRequestClose).not.toHaveBeenCalled()
  })
  it('does not slide while the preferences have not loaded', () => {
    const timing = vi.spyOn(Animated, 'timing')
    ;(prefs as { loaded?: boolean }).loaded = false
    try { open() } finally { delete (prefs as { loaded?: boolean }).loaded }
    expect(timing).not.toHaveBeenCalled()
    timing.mockRestore()
  })
})
