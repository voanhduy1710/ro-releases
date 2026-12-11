// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { StoreApi } from 'zustand/vanilla'
import type { GameStore } from '../../store/game-store.ts'

const runtime = vi.hoisted(() => ({ store: null as StoreApi<GameStore> | null }))
vi.mock('../../store/use-game.ts', async () => {
  const { useStore } = await import('zustand')
  return {
    gameStore: { getState: () => runtime.store!.getState() },
    dispatch: (command: Parameters<GameStore['dispatch']>[0]) => runtime.store!.getState().dispatch(command),
    useGame: <T,>(selector: (store: GameStore) => T): T => useStore(runtime.store!, selector)
  }
})
vi.mock('expo-router', () => ({ useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {}, canGoBack: () => false }) }))
vi.mock('../../ui/preferences.ts', () => ({ useVisualPreferences: () => ({ reduceAnimations: true, damageNumbers: false }) }))
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }))

import { getGameData } from '../../data/game-data.ts'
import { createGameStore } from '../../store/game-store.ts'
import { dispatchRosterFixture } from '../../store/roster-fixture.ts'
import { GoalStrip } from './GoalStrip.tsx'

beforeEach(() => {
  runtime.store = createGameStore(getGameData(), 7)
  dispatchRosterFixture(runtime.store, { kind: 'createCharacter', name: 'Ann', gender: 'Male', hair: { style: 1, color: 0 } })
})
afterEach(cleanup)

const hold = (encounter: unknown): void =>
  runtime.store!.setState((store) => ({
    state: { ...store.state, parties: { ...store.state.parties, p1: { ...store.state.parties.p1!, activity: { kind: 'held', reason: 'wipes' }, wipeStreak: 3, encounter: encounter as never } } }
  }))

describe('GoalStrip Resume', () => {
  it('asks the confirm first when a fight is at risk, and resumes only on Send', () => {
    hold({ any: 'fight' })
    render(<GoalStrip partyId="p1" onOpenMap={() => {}} />)
    fireEvent.click(screen.getByTestId('goal-resume'))
    expect(screen.getByText('Lose the fight?')).toBeTruthy()
    expect(runtime.store!.getState().state.parties.p1?.activity.kind).toBe('held')
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    expect(runtime.store!.getState().state.parties.p1?.activity.kind).not.toBe('held')
  })

  it('resumes at once when no fight is at risk', () => {
    hold(null)
    render(<GoalStrip partyId="p1" onOpenMap={() => {}} />)
    fireEvent.click(screen.getByTestId('goal-resume'))
    expect(screen.queryByText('Lose the fight?')).toBeNull()
    expect(runtime.store!.getState().state.parties.p1?.activity.kind).not.toBe('held')
  })
})
