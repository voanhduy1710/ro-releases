// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
vi.mock('../../data/asset-index.ts', () => ({ assetIndex: { minimap: (map: string) => map === 'field' ? { uri: 'https://assets.invalid/map.png' } : null } }))
import { Minimap } from './Minimap.tsx'
afterEach(cleanup)

it('shows extracted art, toggles off and on, and updates to the arrival map', () => {
  const view = render(<Minimap map="field" />)
  expect(screen.getByTestId('fight-minimap').innerHTML).toContain('map.png')
  fireEvent.click(screen.getByRole('button', { name: 'Hide minimap' }))
  expect(screen.getByRole('button').getAttribute('aria-expanded')).toBe('false')
  expect(screen.queryByTestId('fight-minimap')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Show minimap' }))
  view.rerender(<Minimap map="unknown" />)
  expect(screen.getByText('unknown')).toBeTruthy()
  expect(screen.getByTestId('fight-minimap').innerHTML).not.toContain('map.png')
})
