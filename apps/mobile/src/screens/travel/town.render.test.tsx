// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Profiler } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyBackground, type Command } from '@ro-idle/game-core'
import type { StoreApi } from 'zustand/vanilla'
import type { GameStore } from '../../store/game-store.ts'

const runtime = vi.hoisted(() => ({ store: null as StoreApi<GameStore> | null, commands: [] as Command[] }))
vi.mock('../../store/use-game.ts', async () => {
  const { useStore } = await import('zustand')
  const useGame = <T,>(selector: (store: GameStore) => T): T => useStore(runtime.store!, selector)
  return {
    gameStore: { getState: () => runtime.store!.getState() },
    useGame,
    dispatch: (command: Command) => {
      runtime.commands.push(command)
      return runtime.store!.getState().dispatch(command)
    }
  }
})
vi.mock('../../data/asset-index.ts', () => ({
  assetIndex: { uiPiece: () => null, mapDisplayName: (map: string) => map }
}))

import { getGameData } from '../../data/game-data.ts'
import { createGameStore } from '../../store/game-store.ts'
import { TownButton } from './TownButton.tsx'

const data = getGameData()
const state = () => runtime.store!.getState().state
const patchParty = (patch: object) => {
  const before = state()
  act(() => runtime.store!.setState({ state: { ...before, parties: { ...before.parties, p1: { ...before.parties.p1!, ...patch } } } }))
}

beforeEach(() => {
  runtime.store = createGameStore(data, 7)
  runtime.commands.length = 0
  expect(runtime.store.getState().dispatch({ kind: 'createCharacter', name: 'Ann', gender: 'Female', hair: { style: 1, color: 0 } })).toBeNull()
})
afterEach(cleanup)

describe('Town button', () => {
  it('asks before sending a fighting party home; Cancel sends nothing, Send goes home', () => {
    patchParty({ location: 'prt_fild08', targetMap: 'prt_fild08', activity: { kind: 'fighting', nextEncounterAtMs: null }, background: emptyBackground(1) })
    render(<TownButton partyId="p1" />)
    fireEvent.click(screen.getByTestId('town'))
    expect(screen.getByText('Lose the fight?')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(runtime.commands.some((c) => c.kind === 'setPartyMap')).toBe(false)
    fireEvent.click(screen.getByTestId('town'))
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    expect(runtime.commands.filter((c) => c.kind === 'setPartyMap')).toHaveLength(1)
    expect(state().parties.p1!.targetMap).toBeNull()
  })

  it('sends an idle party in a field home at once', () => {
    patchParty({ location: 'prt_fild08', targetMap: 'prt_fild08', activity: { kind: 'idle' } })
    render(<TownButton partyId="p1" />)
    fireEvent.click(screen.getByTestId('town'))
    expect(screen.queryByText('Lose the fight?')).toBeNull()
    expect(state().parties.p1!.targetMap).toBeNull()
  })

  it('is disabled with the reason when the party is already heading home', () => {
    patchParty({ location: 'prt_fild08', targetMap: null, activity: { kind: 'travelling', route: ['prontera'], arriveAtMs: 1e9, to: 'town' } })
    render(<TownButton partyId="p1" />)
    const button = screen.getByTestId('town') as HTMLButtonElement
    expect(button.disabled).toBe(true)
    expect(screen.getByText('On the way to prontera')).toBeTruthy()
  })

  it('opens the city list for a party in a town', () => {
    patchParty({ location: 'prontera', town: 'prontera', targetMap: null, activity: { kind: 'idle' } })
    render(<TownButton partyId="p1" />)
    fireEvent.click(screen.getByTestId('town'))
    expect(screen.getByTestId('city-list')).toBeTruthy()
  })

  it('shows the reason as text when the button is off', () => {
    patchParty({ location: 'prontera', town: 'prontera', targetMap: null, activity: { kind: 'idle' }, members: [] })
    render(<TownButton partyId="p1" />)
    expect(screen.getByText('No members')).toBeTruthy()
  })
})

describe('Town button redraws (phase 2 fix round 2)', () => {
  it('is not drawn again when the party changes but what the button does does not', () => {
    patchParty({ location: 'prt_fild08', targetMap: 'prt_fild08', activity: { kind: 'fighting', nextEncounterAtMs: null }, background: emptyBackground(1) })
    let commits = 0
    render(
      <Profiler id="town" onRender={() => { commits += 1 }}>
        <TownButton partyId="p1" />
      </Profiler>
    )
    const first = commits
    for (let at = 0; at < 5; at++) patchParty({ wipeStreak: at, activity: { kind: 'fighting', nextEncounterAtMs: at } })
    const before = state()
    act(() => runtime.store!.setState({ state: { ...before, clockMs: before.clockMs + 5 * 60_000 } }))
    expect(commits - first).toBe(0)
    patchParty({ targetMap: null, activity: { kind: 'travelling', route: [state().parties.p1!.town], arriveAtMs: state().clockMs + 600_000, to: 'town' } })
    expect(commits - first).toBe(1)
    expect(screen.getByTestId('town').getAttribute('aria-disabled')).toBe('true')
  })
})
