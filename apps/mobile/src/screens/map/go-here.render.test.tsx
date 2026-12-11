// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Command } from '@ro-idle/game-core'
import type { StoreApi } from 'zustand/vanilla'
import type { GameStore } from '../../store/game-store.ts'

const runtime = vi.hoisted(() => ({ store: null as StoreApi<GameStore> | null, commands: [] as Command[], refuse: null as Command['kind'] | null }))
vi.mock('../../store/use-game.ts', async () => {
  const { useStore } = await import('zustand')
  const useGame = <T,>(selector: (store: GameStore) => T): T => useStore(runtime.store!, selector)
  return {
    gameStore: { getState: () => runtime.store!.getState() },
    useGame,
    dispatch: (command: Command) => {
      runtime.commands.push(command)
      if (runtime.refuse === command.kind) return { kind: 'invalidInput', field: 'test', message: 'Refused for the test.' }
      return runtime.store!.getState().dispatch(command)
    }
  }
})
vi.mock('../../data/asset-index.ts', () => ({
  assetIndex: { uiPiece: () => null, mapDisplayName: (map: string) => map }
}))

import { toastStore, hideToast } from '../../ui/toast-store.ts'
import { getGameData } from '../../data/game-data.ts'
import { createGameStore } from '../../store/game-store.ts'
import { useGoHere } from './use-go-here.tsx'

const data = getGameData()
const state = () => runtime.store!.getState().state

function Harness() {
  const { go, popup, error } = useGoHere()
  return (
    <>
      <button data-testid="go" onClick={() => go('p1', 'pay_fild03', 'Payon Field 3')} />
      {error === null ? null : <span>{error}</span>}
      {popup}
    </>
  )
}

beforeEach(() => {
  runtime.store = createGameStore(data, 7)
  runtime.commands.length = 0
  runtime.refuse = null
  hideToast()
  expect(runtime.store.getState().dispatch({ kind: 'createCharacter', name: 'Ann', gender: 'Female', hair: { style: 1, color: 0 } })).toBeNull()
  const before = state()
  runtime.store.setState({ state: { ...before, parties: { ...before.parties, p1: { ...before.parties.p1!, location: 'new_1-3', targetMap: 'new_1-3', activity: { kind: 'idle' } } } } })
})
afterEach(cleanup)

describe('useGoHere', () => {
  it('warns on the training ground; Cancel changes nothing, Leave sends the party', () => {
    render(<Harness />)
    fireEvent.click(screen.getByTestId('go'))
    expect(screen.getByText('Leave the training ground?')).toBeTruthy()
    expect(screen.getByText(/You cannot come back to the training ground\./)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(runtime.commands.some((c) => c.kind === 'setPartyMap')).toBe(false)
    expect(state().parties.p1!.targetMap).toBe('new_1-3')
    fireEvent.click(screen.getByTestId('go'))
    act(() => fireEvent.click(screen.getByRole('button', { name: 'Leave' })))
    expect(state().parties.p1!.targetMap).toBe('pay_fild03')
  })

  it('toasts the party and the place on success, the refusal inline and in a toast when refused (Task 8.1)', () => {
    render(<Harness />)
    runtime.refuse = 'setPartyMap'
    fireEvent.click(screen.getByTestId('go'))
    act(() => fireEvent.click(screen.getByRole('button', { name: 'Leave' })))
    expect(screen.getByText('Refused for the test.')).toBeTruthy()
    expect(toastStore.getState().current).toBeNull()
    hideToast()
    runtime.refuse = null
    fireEvent.click(screen.getByTestId('go'))
    act(() => fireEvent.click(screen.getByRole('button', { name: 'Leave' })))
    expect(toastStore.getState().current).toEqual(expect.objectContaining({ text: `${state().parties.p1!.name} is on its way to Payon Field 3`, tone: 'good' }))
  })

  it('says the party is already there, not on its way, when the map is its current one; a nameless party reads Party', () => {
    const before = state()
    runtime.store!.setState({ state: { ...before, parties: { ...before.parties, p1: { ...before.parties.p1!, location: 'pay_fild03', targetMap: 'pay_fild03', activity: { kind: 'fighting', nextEncounterAtMs: null }, encounter: null } } } })
    render(<Harness />)
    fireEvent.click(screen.getByTestId('go'))
    expect(toastStore.getState().current).toMatchObject({ text: `${state().parties.p1!.name} is already in Payon Field 3`, tone: 'good' })
    hideToast()
    const now = state()
    runtime.store!.setState({ state: { ...now, parties: { ...now.parties, p1: { ...now.parties.p1!, name: '  ', targetMap: 'new_1-3', location: 'new_1-3', activity: { kind: 'idle' } } } } })
    fireEvent.click(screen.getByTestId('go'))
    act(() => fireEvent.click(screen.getByRole('button', { name: 'Leave' })))
    expect(toastStore.getState().current?.text).toBe('Party is on its way to Payon Field 3')
  })

  it('says heading to, not already in, while the party still travels to the map; already in only on it', () => {
    const before = state()
    runtime.store!.setState({ state: { ...before, parties: { ...before.parties, p1: { ...before.parties.p1!, location: 'prontera', targetMap: 'pay_fild03', activity: { kind: 'travelling', route: ['pay_fild03'], arriveAtMs: before.clockMs + 600_000, to: 'map' } as never, encounter: null } } } })
    render(<Harness />)
    fireEvent.click(screen.getByTestId('go'))
    expect(toastStore.getState().current?.text).toBe(`${state().parties.p1!.name} is already heading to Payon Field 3`)
  })

  it('re-reads the party after the warning: a fight that started meanwhile asks the lost-fight confirm', () => {
    render(<Harness />)
    fireEvent.click(screen.getByTestId('go'))
    expect(screen.getByText('Leave the training ground?')).toBeTruthy()
    const before = state()
    act(() => runtime.store!.setState({ state: { ...before, parties: { ...before.parties, p1: { ...before.parties.p1!, encounter: { monsters: [] } as never } } } }))
    act(() => fireEvent.click(screen.getByRole('button', { name: 'Leave' })))
    expect(screen.getByText('Lose the fight?')).toBeTruthy()
    expect(runtime.commands.some((c) => c.kind === 'setPartyMap')).toBe(false)
  })
})
