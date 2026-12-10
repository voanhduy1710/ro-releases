// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { EmptyState } from './EmptyState.tsx'
import { Strip } from './Strip.tsx'

vi.mock('../data/asset-index.ts', () => ({ assetIndex: { uiPiece: () => null } }))
afterEach(cleanup)

describe('Strip', () => {
  it('renders text, detail and two actions that fire', () => {
    const a = vi.fn(), b = vi.fn()
    render(<Strip tone="warn" text="Low HP" detail="12%" actions={[{ label: 'Heal', onPress: a, testID: 'a' }, { label: 'Ignore', onPress: b, testID: 'b' }]} />)
    expect(screen.getByText('Low HP')).toBeTruthy()
    expect(screen.getByText('12%')).toBeTruthy()
    fireEvent.click(screen.getByTestId('a'))
    fireEvent.click(screen.getByTestId('b'))
    expect(a).toHaveBeenCalledTimes(1)
    expect(b).toHaveBeenCalledTimes(1)
  })
  it('throws with three actions', () => {
    const act = { label: 'x', onPress: () => {} }
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(() => render(<Strip tone="info" text="t" actions={[act, act, act]} />)).toThrow()
    spy.mockRestore()
  })
  it('is a button when onPress is given', () => {
    const onPress = vi.fn()
    render(<Strip tone="good" text="Done" onPress={onPress} testID="s" />)
    fireEvent.click(screen.getByTestId('s'))
    expect(onPress).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('s').getAttribute('role')).toBe('button')
  })
})

describe('EmptyState', () => {
  it('shows the sentence and a button', () => {
    const onPress = vi.fn()
    render(<EmptyState text="Nothing here" action={{ label: 'Browse', onPress, testID: 'e' }} />)
    expect(screen.getByText('Nothing here')).toBeTruthy()
    fireEvent.click(screen.getByTestId('e'))
    expect(onPress).toHaveBeenCalledTimes(1)
  })
  it('works without action', () => {
    render(<EmptyState text="Empty" />)
    expect(screen.queryByRole('button')).toBeNull()
  })
})
