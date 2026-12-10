// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Badge } from './Badge.tsx'
import { Chip } from './Chip.tsx'

vi.mock('../data/asset-index.ts', () => ({ assetIndex: { uiPiece: () => null } }))
afterEach(cleanup)

describe('Badge', () => {
  it('renders nothing at 0 or below', () => {
    const { container } = render(<Badge count={0} />)
    expect(container.textContent).toBe('')
    cleanup()
    expect(render(<Badge count={-2} />).container.textContent).toBe('')
  })
  it('shows the number, and 99+ above 99', () => {
    render(<Badge count={7} />)
    expect(screen.getByText('7')).toBeTruthy()
    cleanup()
    render(<Badge count={120} />)
    expect(screen.getByText('99+')).toBeTruthy()
  })
  it('shows a label', () => {
    render(<Badge label="NEW" tone="info" />)
    expect(screen.getByText('NEW')).toBeTruthy()
  })
})

describe('Chip', () => {
  it('is a toggle button that reports pressed and disabled', () => {
    render(<Chip label="Sword" selected disabled testID="c" />)
    const el = screen.getByTestId('c')
    expect(el.getAttribute('role')).toBe('button')
    expect(el.getAttribute('aria-pressed')).toBe('true')
    expect(el.hasAttribute('aria-selected')).toBe(false)
    expect(el.getAttribute('aria-disabled')).toBe('true')
    cleanup()
    render(<Chip label="Axe" testID="c" />)
    expect(screen.getByTestId('c').getAttribute('aria-pressed')).toBe('false')
  })
  it('shows tag text and badge', () => {
    render(<Chip label="Map" tag={{ text: 'Locked', tone: 'warn' }} badge={3} />)
    expect(screen.getByText('Locked')).toBeTruthy()
    expect(screen.getByText('3')).toBeTruthy()
  })
  it('fires onPress', () => {
    const onPress = vi.fn()
    render(<Chip label="Go" onPress={onPress} testID="c" />)
    fireEvent.click(screen.getByTestId('c'))
    expect(onPress).toHaveBeenCalledTimes(1)
  })
})
