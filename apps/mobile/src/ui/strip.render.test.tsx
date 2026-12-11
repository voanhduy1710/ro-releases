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
  it('throws with three actions in a development build', () => {
    vi.stubGlobal('__DEV__', true)
    const act = { label: 'x', onPress: () => {} }
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(() => render(<Strip tone="info" text="t" actions={[act, act, act]} />)).toThrow()
    spy.mockRestore()
    vi.unstubAllGlobals()
  })
  it('renders only the first two of three actions in a release build, even with repeated labels', () => {
    vi.stubGlobal('__DEV__', false)
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    render(<Strip tone="info" text="t" actions={[{ label: 'Go', onPress: () => {} }, { label: 'Go', onPress: () => {} }, { label: 'Third', onPress: () => {} }]} />)
    expect(screen.getAllByRole('button', { name: 'Go' })).toHaveLength(2)
    expect(screen.queryByRole('button', { name: 'Third' })).toBeNull()
    expect(spy.mock.calls.some((call) => String(call[0]).includes('same key'))).toBe(false)
    spy.mockRestore()
    vi.unstubAllGlobals()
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

describe('Strip long text', () => {
  it('lets the text wrap instead of cutting it to one line, keeping the action', () => {
    const long = 'Tester has 138 status and 9 skill points to spend'
    render(<Strip tone="warn" text={long} actions={[{ label: 'Open', onPress: () => {}, testID: 'open' }]} />)
    // RN Web clamps several lines with -webkit-box; a single line is nowrap.
    const cls = screen.getByText(long).className
    expect(cls).toContain('WebkitBoxOrient')
    expect(cls).not.toContain('whiteSpace')
    expect(screen.getByTestId('open')).toBeTruthy()
  })
})
