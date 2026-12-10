// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Command, Party } from '@ro-idle/game-core'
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
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }))
vi.mock('../../ui/preferences.ts', () => ({ useVisualPreferences: () => ({ reduceAnimations: true, damageNumbers: true }) }))
vi.mock('../../data/asset-index.ts', () => ({
  assetIndex: { uiPiece: () => null, itemIcon: () => null, monsterSheet: () => null, minimap: () => null, mapDisplayName: (map: string) => map }
}))
vi.mock('../../render/SpriteCanvas.tsx', () => ({ SpriteCanvas: () => null, spriteNowMs: () => 0 }))

import { toastStore, hideToast } from '../../ui/toast-store.ts'
import { getGameData } from '../../data/game-data.ts'
import { useGame } from '../../store/use-game.ts'
import { createGameStore } from '../../store/game-store.ts'
import { dispatchRosterFixture } from '../../store/roster-fixture.ts'
import { MapSheet } from './MapSheet.tsx'

const data = getGameData()
const state = () => runtime.store!.getState().state
const make = (name: string): Command => ({ kind: 'createCharacter', name, gender: 'Female', hair: { style: 1, color: 0 } })
const changeParty = (id: string, changes: Partial<Party>): void => {
  const before = state()
  runtime.store!.getState().replaceState({ ...before, parties: { ...before.parties, [id]: { ...before.parties[id]!, ...changes } } })
}

/** Passes the watched party live: the sheet itself must keep the one it was opened for. */
function Harness() {
  const watched = useGame((store) => store.watchPartyId)
  const [open, setOpen] = useState(false)
  return (
    <>
      <button data-testid="open" onClick={() => setOpen(true)} />
      <MapSheet visible={open} partyId={watched ?? ''} onClose={() => setOpen(false)} />
    </>
  )
}

beforeEach(() => {
  runtime.store = createGameStore(data, 7)
  runtime.commands.length = 0
  runtime.refuse = null
  hideToast()
  dispatchRosterFixture(runtime.store, make('Ann'))
  dispatchRosterFixture(runtime.store, make('Bob'))
  for (const id of ['p1', 'p2']) changeParty(id, { location: 'prontera', town: 'prontera', targetMap: null, activity: { kind: 'idle' }, encounter: null })
  runtime.store.getState().watch('p1')
})
afterEach(cleanup)

describe('MapSheet (Task 3.3)', () => {
  it('keeps the party it was opened for: watch B meanwhile, Go here moves A and leaves B alone', () => {
    render(<Harness />)
    const nameA = state().parties.p1!.name
    const beforeB = state().parties.p2!
    fireEvent.click(screen.getByTestId('open'))
    expect(screen.getByText(`Where should ${nameA} go?`)).toBeTruthy()
    act(() => runtime.store!.getState().watch('p2'))
    expect(screen.getByText(`Where should ${nameA} go?`)).toBeTruthy()
    const row = screen.getAllByRole('button').find((b) => / · Lv /.test(b.textContent ?? ''))!
    fireEvent.click(row)
    act(() => fireEvent.click(screen.getByRole('button', { name: /^Go here/ })))
    const sent = runtime.commands.find((c) => c.kind === 'setPartyMap')
    expect(sent).toMatchObject({ kind: 'setPartyMap', partyId: 'p1' })
    expect(state().parties.p1!.targetMap).toBe(sent?.kind === 'setPartyMap' ? sent.map : 'none')
    expect(state().parties.p2!.targetMap).toBe(beforeB.targetMap)
    expect(state().parties.p2!.location).toBe(beforeB.location)
    // Sent: the sheet closes.
    expect(screen.queryByTestId('map-sheet-panel')).toBeNull()
  })

  it('opens with the Suited chip on, a Town row and a Roam row, and search', () => {
    render(<Harness />)
    fireEvent.click(screen.getByTestId('open'))
    expect(screen.getByRole('button', { name: 'Suited' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByLabelText('Search maps')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Town · prontera' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Roam…' })).toBeTruthy()
    // The roam editor is a step: closed at first, opened by Roam…, and it closes back to the rows.
    expect(screen.queryByRole('button', { name: /^Start roaming/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Roam…' }))
    expect(screen.getByRole('button', { name: 'Start roaming (0 maps)' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Roam…' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Close roam editor' }))
    expect(screen.getByRole('button', { name: 'Roam…' })).toBeTruthy()
  })

  it('Town in a town opens the Kafra city list; in a field it sends the opened party home', () => {
    render(<Harness />)
    fireEvent.click(screen.getByTestId('open'))
    fireEvent.click(screen.getByRole('button', { name: 'Town · prontera' }))
    expect(screen.getByText('Kafra: go to a city')).toBeTruthy()
    cleanup()
    changeParty('p1', { location: 'prt_fild08', targetMap: 'prt_fild08' })
    render(<Harness />)
    fireEvent.click(screen.getByTestId('open'))
    act(() => runtime.store!.getState().watch('p2'))
    act(() => fireEvent.click(screen.getByRole('button', { name: 'Town · prontera' })))
    expect(runtime.commands).toContainEqual({ kind: 'setPartyMap', partyId: 'p1', map: null })
  })

  it('Start roaming sends setRoam for the party it was opened for and closes the sheet', () => {
    render(<Harness />)
    fireEvent.click(screen.getByTestId('open'))
    act(() => runtime.store!.getState().watch('p2'))
    fireEvent.click(screen.getByRole('button', { name: 'Roam…' }))
    fireEvent.click(screen.getByRole('button', { name: /^Use area/ }))
    act(() => fireEvent.click(screen.getByRole('button', { name: /^Start roaming \([1-9]/ })))
    const roam = runtime.commands.find((c) => c.kind === 'setRoam')
    expect(roam).toMatchObject({ kind: 'setRoam', partyId: 'p1' })
    expect(state().parties.p1!.roam?.active).toBe(true)
    expect(screen.queryByTestId('map-sheet-panel')).toBeNull()
  })

  it('Roam from the training ground asks the training-ground warning first (F4)', () => {
    changeParty('p1', { location: 'new_1-3', targetMap: 'new_1-3', town: 'prontera' })
    render(<Harness />)
    fireEvent.click(screen.getByTestId('open'))
    fireEvent.click(screen.getByRole('button', { name: 'Roam…' }))
    fireEvent.click(screen.getByRole('button', { name: /^Use area/ }))
    act(() => fireEvent.click(screen.getByRole('button', { name: /^Start roaming \([1-9]/ })))
    expect(screen.getByText('Leave the training ground?')).toBeTruthy()
    expect(screen.getByText(/You cannot come back to the training ground\./)).toBeTruthy()
    act(() => fireEvent.click(screen.getByRole('button', { name: 'Cancel' })))
    expect(runtime.commands.some((c) => c.kind === 'setRoam')).toBe(false)
    expect(screen.getByTestId('map-sheet-panel')).toBeTruthy()
    act(() => fireEvent.click(screen.getByRole('button', { name: /^Start roaming \([1-9]/ })))
    act(() => fireEvent.click(screen.getByRole('button', { name: 'Leave' })))
    expect(runtime.commands.find((c) => c.kind === 'setRoam')).toMatchObject({ kind: 'setRoam', partyId: 'p1' })
    expect(screen.queryByTestId('map-sheet-panel')).toBeNull()
  })

  it('Town home closes the sheet once the party is sent', () => {
    changeParty('p1', { location: 'prt_fild08', targetMap: 'prt_fild08' })
    render(<Harness />)
    fireEvent.click(screen.getByTestId('open'))
    act(() => fireEvent.click(screen.getByRole('button', { name: 'Town · prontera' })))
    expect(runtime.commands).toContainEqual({ kind: 'setPartyMap', partyId: 'p1', map: null })
    expect(screen.queryByTestId('map-sheet-panel')).toBeNull()
  })

  it('a Kafra warp closes the sheet; the city list stays open while choosing', () => {
    const before = state()
    runtime.store!.getState().replaceState({ ...before, account: { ...before.account, zeny: 1_000_000 } })
    render(<Harness />)
    fireEvent.click(screen.getByTestId('open'))
    fireEvent.click(screen.getByRole('button', { name: 'Town · prontera' }))
    expect(screen.getByText('Kafra: go to a city')).toBeTruthy()
    expect(screen.getByTestId('map-sheet-panel')).toBeTruthy()
    const city = screen.getAllByRole('button').find((b) => (b.getAttribute('data-testid') ?? '').startsWith('city-') && b.getAttribute('aria-disabled') !== 'true')!
    act(() => fireEvent.click(city))
    expect(runtime.commands.some((c) => c.kind === 'sendPartyToTown' && c.partyId === 'p1')).toBe(true)
    expect(screen.queryByText('Kafra: go to a city')).toBeNull()
    expect(screen.queryByTestId('map-sheet-panel')).toBeNull()
  })

  it('a refused Go here leaves the map sheet open and shows the refusal (Task 8.1)', () => {
    render(<Harness />)
    fireEvent.click(screen.getByTestId('open'))
    const row = screen.getAllByRole('button').find((b) => / · Lv /.test(b.textContent ?? ''))!
    fireEvent.click(row)
    runtime.refuse = 'setPartyMap'
    act(() => fireEvent.click(screen.getByRole('button', { name: /^Go here/ })))
    expect(screen.getByTestId('map-sheet-panel')).toBeTruthy()
    expect(screen.getAllByText('Refused for the test.').length).toBeGreaterThan(0)
    expect(toastStore.getState().current).toMatchObject({ text: 'Refused for the test.', tone: 'bad' })
  })

  it('a refused Kafra warp keeps the city list and the sheet open and says why (Task 8.1)', () => {
    const before = state()
    runtime.store!.getState().replaceState({ ...before, account: { ...before.account, zeny: 1_000_000 } })
    render(<Harness />)
    fireEvent.click(screen.getByTestId('open'))
    fireEvent.click(screen.getByRole('button', { name: 'Town · prontera' }))
    const city = screen.getAllByRole('button').find((b) => (b.getAttribute('data-testid') ?? '').startsWith('city-') && b.getAttribute('aria-disabled') !== 'true')!
    runtime.refuse = 'sendPartyToTown'
    act(() => fireEvent.click(city))
    expect(screen.getByText('Kafra: go to a city')).toBeTruthy()
    expect(screen.getByTestId('map-sheet-panel')).toBeTruthy()
    expect(screen.getByText('Refused for the test.')).toBeTruthy()
  })

  it('Start roaming says it started in a toast, which outlives the closed sheet (Task 8.1)', () => {
    render(<Harness />)
    fireEvent.click(screen.getByTestId('open'))
    fireEvent.click(screen.getByRole('button', { name: 'Roam…' }))
    fireEvent.click(screen.getByRole('button', { name: /^Use area/ }))
    act(() => fireEvent.click(screen.getByRole('button', { name: /^Start roaming \([1-9]/ })))
    expect(screen.queryByTestId('map-sheet-panel')).toBeNull()
    expect(toastStore.getState().current).toMatchObject({ text: `${state().parties.p1!.name} sets out to roam`, tone: 'good' })
  })

  it('a refused roam start keeps the sheet open and shows the refusal', () => {
    render(<Harness />)
    fireEvent.click(screen.getByTestId('open'))
    fireEvent.click(screen.getByRole('button', { name: 'Roam…' }))
    fireEvent.click(screen.getByRole('button', { name: /^Use area/ }))
    runtime.refuse = 'setRoam'
    act(() => fireEvent.click(screen.getByRole('button', { name: /^Start roaming \([1-9]/ })))
    expect(screen.getByTestId('map-sheet-panel')).toBeTruthy()
    expect(screen.getByText('Refused for the test.')).toBeTruthy()
  })

  it('closes by itself when its party is gone', () => {
    render(<Harness />)
    fireEvent.click(screen.getByTestId('open'))
    expect(screen.getByTestId('map-sheet-panel')).toBeTruthy()
    act(() => {
      const before = state()
      const { p1: _gone, ...parties } = before.parties
      runtime.store!.getState().replaceState({ ...before, parties })
    })
    expect(screen.queryByTestId('map-sheet-panel')).toBeNull()
  })
})
