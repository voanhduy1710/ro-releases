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
