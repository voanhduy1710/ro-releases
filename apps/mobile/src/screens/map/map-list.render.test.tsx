// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { StoreApi } from 'zustand/vanilla'
import type { GameStore } from '../../store/game-store.ts'

const runtime = vi.hoisted(() => ({ store: null as StoreApi<GameStore> | null }))
vi.mock('../../store/use-game.ts', async () => {
  const { useStore } = await import('zustand')
  const useGame = <T,>(selector: (store: GameStore) => T): T => useStore(runtime.store!, selector)
  return { gameStore: { getState: () => runtime.store!.getState() }, useGame, dispatch: () => undefined }
})
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }))
vi.mock('../../ui/preferences.ts', () => ({ useVisualPreferences: () => ({ reduceAnimations: true, damageNumbers: true }) }))
vi.mock('../../data/asset-index.ts', () => ({
  assetIndex: { uiPiece: () => null, itemIcon: () => null, monsterSheet: () => null, mapDisplayName: (map: string) => map }
}))
vi.mock('../../render/SpriteCanvas.tsx', () => ({ SpriteCanvas: () => null, spriteNowMs: () => 0 }))
vi.mock('./PartyPanel.tsx', () => ({ PartyPanel: () => null }))

import { getGameData } from '../../data/game-data.ts'
import { playDemo } from '../../debug/play-demo.ts'
import { createGameStore } from '../../store/game-store.ts'
import { MapScreen } from './MapScreen.tsx'

beforeEach(() => {
  runtime.store = createGameStore(getGameData(), 7)
  const { dispatch, skip } = runtime.store.getState()
  expect(playDemo('Aya', dispatch, () => runtime.store!.getState().state)).toBeNull()
  skip(240_000)
})
afterEach(cleanup)

it('lists maps flat and nearest first with a Suited chip on, and groups by area on request', () => {
  render(<MapScreen partyId="p1" />)
  expect(screen.getByRole('button', { name: 'Suited' }).getAttribute('aria-pressed')).toBe('true')
  expect(screen.getByRole('button', { name: 'By area' }).getAttribute('aria-pressed')).toBe('false')
  expect(screen.queryByText('Hard')).toBeNull()
  expect(screen.queryByText('Deadly')).toBeNull()
  expect(screen.getAllByText(/ · Lv /).length).toBeGreaterThan(0)
  fireEvent.click(screen.getByRole('button', { name: 'Suited' }))
  expect(screen.getByRole('button', { name: 'Suited' }).getAttribute('aria-pressed')).toBe('false')
  fireEvent.click(screen.getByRole('button', { name: 'By area' }))
  expect(screen.getByRole('button', { name: 'By area' }).getAttribute('aria-pressed')).toBe('true')
})

it('shows a Suited hint when nothing is suited, and the old line once Suited is off', () => {
  render(<MapScreen partyId="p1" />)
  fireEvent.change(screen.getByLabelText('Search maps'), { target: { value: 'zzzz' } })
  expect(screen.getByText('No suited maps here. Turn off Suited to see all.')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Suited' }))
  expect(screen.getByText('No map matches.')).toBeTruthy()
})

it('roam Use area counts every map of the area, whether Suited is on or off', () => {
  render(<MapScreen partyId="p1" />)
  fireEvent.click(screen.getByRole('button', { name: 'Choose roam maps' }))
  const count = () => Number(/Use area \((\d+)\)/.exec(screen.getByRole('button', { name: /Use area/ }).textContent ?? '')?.[1])
  const suitedOn = count()
  fireEvent.click(screen.getByRole('button', { name: 'Suited' }))
  const suitedOff = count()
  expect(suitedOn).toBe(suitedOff)
  expect(suitedOn).toBeGreaterThan(50)
})


it('opens a map in the detail sheet; Add to roam puts it in the roam editor', () => {
  render(<MapScreen partyId="p1" />)
  const first = screen.getAllByRole('button').find((b) => / · Lv /.test(b.textContent ?? ''))!
  fireEvent.click(first)
  expect(screen.getByTestId('map-detail-panel')).toBeTruthy()
  expect(screen.getByRole('button', { name: /^Go here|^Farming here|^No route yet/ })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Add to roam' }))
  expect(screen.queryByTestId('map-detail-panel')).toBeNull()
  expect(screen.getByRole('button', { name: 'Start roaming (1 maps)' })).toBeTruthy()
})
