// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Party, PartyRates } from '@ro-idle/game-core'
import type { StoreApi } from 'zustand/vanilla'
import type { GameStore } from '../../store/game-store.ts'

const runtime = vi.hoisted(() => ({ store: null as StoreApi<GameStore> | null }))
vi.mock('../../store/use-game.ts', async () => {
  const { useStore } = await import('zustand')
  return { useGame: <T,>(selector: (store: GameStore) => T): T => useStore(runtime.store!, selector) }
})
vi.mock('../../data/asset-index.ts', () => ({ assetIndex: { uiPiece: () => null } }))

import { getGameData } from '../../data/game-data.ts'
import { createGameStore } from '../../store/game-store.ts'
import { addLive, startLive } from '../../store/live-earnings.ts'
import { EarningsLine } from './EarningsLine.tsx'

const data = getGameData()

beforeEach(() => {
  runtime.store = createGameStore(data, 1)
  expect(runtime.store.getState().dispatch({ kind: 'createCharacter', name: 'Aldric', gender: 'Male', hair: { style: 1, color: 0 } })).toBeNull()
})
afterEach(cleanup)

function measure(rates: PartyRates | null) {
  const before = runtime.store!.getState().state
  const id = Object.keys(before.parties)[0]!
  const party = before.parties[id]!
  runtime.store!.getState().replaceState({ ...before, parties: { ...before.parties, [id]: { ...party, background: { ...party.background!, rates } } as Party } })
  return id
}

describe('EarningsLine', () => {
  it('says Measuring… before the party is measured, then the earnings, and collapses on tap', () => {
    const id = Object.keys(runtime.store!.getState().state.parties)[0]!
    render(<EarningsLine partyId={id} />)
    expect(screen.getByText('Measuring…')).toBeTruthy()
    expect(screen.getByRole('button').getAttribute('aria-label')).toBe('Earnings: measuring')
    act(() => { measure({ expPerHour: { c1: { base: 1240, job: 610 } }, killsPerHour: { 1002: 85 } } as unknown as PartyRates) })
    expect(screen.getByText(/^Base 1,240\/h · Job 610\/h · 85 kills\/h · level in /)).toBeTruthy()
    fireEvent.click(screen.getByRole('button'))
    expect(screen.getByText('Earnings ▸')).toBeTruthy()
    expect(screen.queryByText(/Base 1,240/)).toBeNull()
    fireEvent.click(screen.getByRole('button'))
    expect(screen.getByText(/Base 1,240/)).toBeTruthy()
  })

  it("shows the watched party's live numbers once a minute of its events is counted, in light text", () => {
    const before = runtime.store!.getState().state
    const id = Object.keys(before.parties)[0]!
    const leader = before.parties[id]!.members[0]!
    render(<EarningsLine partyId={id} />)
    const start = before.clockMs
    const live = addLive(
      startLive(id, start),
      [
        { kind: 'exp', atMs: start + 10_000, characterId: leader, base: 20, job: 10 },
        { kind: 'death', atMs: start + 10_000, partyId: id, id: 'm1' }
      ],
      [leader],
      start + 10_000
    )
    act(() => { runtime.store!.setState({ live, state: { ...before, clockMs: start + 30_000 } }) })
    expect(screen.getByText('Measuring…')).toBeTruthy()
    act(() => { runtime.store!.setState({ state: { ...before, clockMs: start + 60_000 } }) })
    const line = screen.getByText(/^Base 1,200\/h · Job 600\/h · 60 kills\/h/)
    // Light text with a shadow on the dark-blue screen (the muted grey was about 1.6:1 there).
    expect(getComputedStyle(line).color).toMatch(/^rgba?\(255, 255, 255(, 1(\.0+)?)?\)$/)
  })
})
