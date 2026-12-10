// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Sheet } from './Sheet.tsx'
import { Text } from './Text.tsx'

const prefs = vi.hoisted(() => ({ reduceAnimations: false, damageNumbers: true }))
vi.mock('../data/asset-index.ts', () => ({ assetIndex: { uiPiece: () => null } }))
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 20, left: 0, right: 0 }) }))
vi.mock('./preferences.ts', () => ({ useVisualPreferences: () => prefs }))
afterEach(() => { cleanup(); prefs.reduceAnimations = false })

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
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onRequestClose).toHaveBeenCalledTimes(3)
  })

  it('stops listening for Escape once closed', () => {
    const onRequestClose = vi.fn()
    const { rerender } = render(<Sheet visible title="T" onRequestClose={onRequestClose}><Text>x</Text></Sheet>)
    rerender(<Sheet visible={false} title="T" onRequestClose={onRequestClose}><Text>x</Text></Sheet>)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onRequestClose).not.toHaveBeenCalled()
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
