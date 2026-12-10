// @vitest-environment happy-dom
import { act, cleanup, render } from '@testing-library/react'
import { Profiler } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Command, Party } from '@ro-idle/game-core'
import type { StoreApi } from 'zustand/vanilla'
import type { GameStore } from '../../store/game-store.ts'

const runtime = vi.hoisted(() => ({ store: null as StoreApi<GameStore> | null }))
vi.mock('../../store/use-game.ts', async () => {
  const { useStore } = await import('zustand')
  const useGame = <T,>(selector: (store: GameStore) => T): T => useStore(runtime.store!, selector)
  return {
    gameStore: { getState: () => runtime.store!.getState() },
    useGame,
    useWatchedParty: () => useGame((store) => (store.watchPartyId === null ? undefined : store.state.parties[store.watchPartyId])),
    dispatch: (command: Command) => runtime.store!.getState().dispatch(command)
  }
})
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }))
vi.mock('../../ui/preferences.ts', () => ({ useVisualPreferences: () => ({ reduceAnimations: true, damageNumbers: true }) }))
vi.mock('../../data/asset-index.ts', () => ({
  assetIndex: { uiPiece: () => null, itemIcon: () => null, monsterSheet: () => null, mapDisplayName: (map: string) => map }
}))
// The panel's own words ("Fighting Poring", "Resting") change with the fight; it redraws by itself for those. This
// test counts the list around it.
vi.mock('../../render/SpriteCanvas.tsx', () => ({ SpriteCanvas: () => null, spriteNowMs: () => 0 }))
vi.mock('./PartyPanel.tsx', () => ({ PartyPanel: () => null }))

import { getGameData } from '../../data/game-data.ts'
import { playDemo } from '../../debug/play-demo.ts'
import { createGameStore } from '../../store/game-store.ts'
import { MapScreen } from './MapScreen.tsx'

const data = getGameData()

beforeEach(() => {
  runtime.store = createGameStore(data, 7)
  // The demo's Novice walks to prt_fild08 and farms there (as in the game store's own tests).
  const { dispatch, skip } = runtime.store.getState()
  expect(playDemo('Aya', dispatch, () => runtime.store!.getState().state)).toBeNull()
  skip(240_000)
  expect(runtime.store.getState().state.parties.p1?.location).toBe('prt_fild08')
})
afterEach(cleanup)

it('an open map list is not drawn again on every tick of its party\'s fight (phase 2 fix 3)', () => {
  let commits = 0
  render(
    <Profiler id="map" onRender={() => { commits += 1 }}>
      <MapScreen partyId="p1" />
    </Profiler>
  )
  const first = commits
  let partyChanges = 0
  let last: Party | undefined = runtime.store!.getState().state.parties.p1
  for (let at = 0; at < 240; at++) {
    act(() => { runtime.store!.getState().step(250) })
    const now = runtime.store!.getState().state.parties.p1
    if (now !== last) partyChanges += 1
    last = now
  }
  // The party object changes with nearly every blow; the list follows only its place, leader level and words.
  expect(partyChanges).toBeGreaterThan(20)
  expect(commits - first).toBeLessThanOrEqual(2)
})
