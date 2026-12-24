// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
vi.mock('../../data/asset-index.ts', () => ({ assetIndex: { mapDisplayName: (map: string) => map === 'new_1-3' ? 'Training Ground 1' : map, minimap: (map: string) => map === 'field' ? { uri: 'https://assets.invalid/map.png' } : null } }))
import { Minimap, MinimapPicture } from './Minimap.tsx'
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

it('draws the same box with a road and the party dot for a map without a picture', () => {
  render(<><MinimapPicture map="field" party testID="with" /><MinimapPicture map="unknown" party testID="without" /></>)
  const [box, empty] = [screen.getByTestId('with'), screen.getByTestId('without')]
  expect(empty.querySelector('img')).toBeNull()
  expect(empty.children.length).toBe(box.children.length)
  expect(empty.querySelector('[aria-label="Party"]')).toBeTruthy()
  for (const side of ['width', 'height'] as const) expect(getComputedStyle(empty)[side]).toBe(getComputedStyle(box)[side])
})

it('labels the minimap with the place name, never the map code', () => {
  render(<Minimap map="new_1-3" />)
  expect(screen.getByText('Training Ground 1')).toBeTruthy()
  expect(screen.queryByText('new_1-3')).toBeNull()
})

it('lets a long place name take a second line instead of cutting it (phase 2 fix 13)', () => {
  render(<Minimap map="new_1-3" />)
  const label = screen.getByText('Training Ground 1')
  expect(getComputedStyle(label).whiteSpace).not.toBe('nowrap')
})

it('lies in the top left corner, away from where the monsters come in, and is easy to tap when it is hidden', () => {
  render(<Minimap map="field" />)
  const button = screen.getByRole('button', { name: 'Hide minimap' })
  expect(getComputedStyle(button).left).toBe('2px')
  expect(getComputedStyle(button).right).not.toBe('4px')
  fireEvent.click(button)
  const hidden = getComputedStyle(screen.getByRole('button', { name: 'Show minimap' }))
  expect(parseFloat(hidden.minHeight)).toBeGreaterThanOrEqual(44)
  expect(parseFloat(hidden.width)).toBeGreaterThanOrEqual(44)
})
