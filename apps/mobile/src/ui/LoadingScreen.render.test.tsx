// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { LoadingScreen } from './LoadingScreen.tsx'

afterEach(cleanup)

describe('LoadingScreen', () => {
  it('shows the app icon and the given text', () => {
    render(<LoadingScreen text="Loading save…" />)
    expect(screen.getByText('Loading save…')).toBeTruthy()
    expect(screen.getByTestId('loading-icon')).toBeTruthy()
  })
  it('shows the attention text unchanged', () => {
    render(<LoadingScreen text="Local save needs attention" />)
    expect(screen.getByText('Local save needs attention')).toBeTruthy()
  })
})

describe('LoadingScreen a11y', () => {
  it('is a busy progressbar while loading', () => {
    render(<LoadingScreen text="Loading save…" />)
    const bar = screen.getByRole('progressbar')
    expect(bar.getAttribute('aria-busy')).toBe('true')
  })
  it('announces the blocked text as an alert, not busy', () => {
    render(<LoadingScreen text="Local save needs attention" busy={false} />)
    expect(screen.queryByRole('progressbar')).toBeNull()
    expect(screen.getByRole('alert').textContent).toBe('Local save needs attention')
  })
})
