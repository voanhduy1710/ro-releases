// @vitest-environment happy-dom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { StoreApi } from 'zustand/vanilla'
import type { GameStore } from '../../store/game-store.ts'

const runtime = vi.hoisted(() => ({ store: null as StoreApi<GameStore> | null }))
vi.mock('../../store/use-game.ts', async () => {
  const { useStore } = await import('zustand')
  return {
    gameStore: { getState: () => runtime.store!.getState() },
    useGame: <T,>(selector: (store: GameStore) => T): T => useStore(runtime.store!, selector),
    useFeed: () => useStore(runtime.store!, (store) => store.feed)
  }
})
vi.mock('../../render/SpriteCanvas.tsx', () => ({ spriteNowMs: () => 1000 }))

import { getGameData } from '../../data/game-data.ts'
import { playDemo } from '../../debug/play-demo.ts'
import { createGameStore } from '../../store/game-store.ts'
import { useScene } from './use-scene.ts'

afterEach(cleanup)

it('drops the fight from before the time away when the app is opened: the feed was empty then and is empty after it', () => {
  // A party in the middle of a fight, as a save holds it.
  const played = createGameStore(getGameData(), 1)
  expect(playDemo('Aya', played.getState().dispatch, () => played.getState().state)).toBeNull()
  for (let second = 0; second < 600 && (played.getState().state.parties.p1?.encounter ?? null) === null; second++) played.getState().step(1_000)
  const saved = played.getState().state
  expect(saved.parties.p1?.encounter ?? null).not.toBeNull()

  runtime.store = createGameStore(getGameData(), 1)
  runtime.store.getState().replaceState(saved)
  const { result } = renderHook(() => useScene('p1'))
  expect(result.current.scene.monsters.length).toBeGreaterThan(0)

  // The time away ends between two fights.
  act(() => {
    const party = saved.parties.p1!
    runtime.store!.setState({ state: { ...saved, parties: { ...saved.parties, p1: { ...party, encounter: null, activity: { kind: 'fighting', nextEncounterAtMs: saved.clockMs + 5_000 } } } } })
    runtime.store!.getState().clearFeed()
  })
  expect(result.current.scene).toMatchObject({ monsters: [], members: {} })
})
