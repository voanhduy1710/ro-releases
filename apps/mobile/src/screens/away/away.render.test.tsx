// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyPartySummary, type CatchUpSummary } from '@ro-idle/game-core'
import type { StoreApi } from 'zustand/vanilla'
import type { GameStore } from '../../store/game-store.ts'

const runtime = vi.hoisted(() => ({ store: null as StoreApi<GameStore> | null }))
vi.mock('../../store/use-game.ts', async () => {
  const { useStore } = await import('zustand')
  return {
    gameStore: { getState: () => runtime.store!.getState() },
    useGame: <T,>(selector: (store: GameStore) => T): T => useStore(runtime.store!, selector)
  }
})
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }))
vi.mock('../../data/asset-index.ts', () => ({
  assetIndex: {
    bodySheet: () => null,
    headSheet: () => null,
    monsterSheet: () => null,
    itemIcon: () => null,
    skillIcon: () => null,
    uiPiece: (name: string) => ({ source: { uri: `https://assets.invalid/${name}.png` }, width: 4, height: 4 }),
    background: () => null, mapDisplayName: (map: string) => (map === 'prontera' ? 'Prontera' : map)
  }
}))
vi.mock('../../ui/art.tsx', async () => ({
  ...(await vi.importActual('../../ui/art.tsx')),
  useBoxSize: () => ({ size: { width: 200, height: 20 }, onLayout: () => {} })
}))

import { getGameData } from '../../data/game-data.ts'
import { createGameStore } from '../../store/game-store.ts'
import { dispatchRosterFixture } from '../../store/roster-fixture.ts'
import { AwaySummary } from './AwaySummary.tsx'

const data = getGameData()
beforeEach(() => {
  runtime.store = createGameStore(data, 7)
  for (const name of ['Ann', 'Bob']) dispatchRosterFixture(runtime.store, { kind: 'createCharacter', name, gender: 'Male', hair: { style: 1, color: 0 } })
})
afterEach(cleanup)

describe('away summary dialog (stage 4 Task 7)', () => {
  it('cannot be closed while the time away is being made up', () => {
    runtime.store!.getState().setAway({ awayMs: 3_600_000, coveredMs: 60_000, done: false })
    render(<AwaySummary />)
    expect(screen.getByText(/Calculating/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'OK' }))
    expect(runtime.store!.getState().away).not.toBeNull()
  })

  it('lists each party that did something, with a hold in red; OK closes it and drops the summary', () => {
    const p1 = { ...emptyPartySummary(), kills: 42, exp: { c1: { base: 1_200, job: 800 } }, drops: { 909: 30, 4001: 1 } }
    const p2 = { ...emptyPartySummary(), deaths: 3, wipes: 3, alerts: [{ kind: 'held' as const, atMs: 1_000 }] }
    const summary: CatchUpSummary = { elapsedMs: 3_600_000, parties: { p1, p2 } }
    runtime.store!.setState({ awaySummary: summary })
    runtime.store!.getState().setAway({ awayMs: 3_600_000, coveredMs: 3_600_000, done: true })
    render(<AwaySummary />)
    const first = screen.getByTestId('away-p1')
    expect(first.textContent).toContain('Exp: 1,200 base / 800 job')
    expect(first.textContent).toContain('42 kills')
    // Cards come first in the drops.
    expect(first.textContent).toMatch(/Drops: Poring Card ×1, Jellopy ×30/)
    const held = screen.getByTestId('away-p2')
    expect(held.textContent).toMatch(/held/i)
    const red = Array.from(held.querySelectorAll('div')).filter((node) => node.textContent !== '' && node.children.length === 0 && (node as HTMLElement).style.color === 'rgba(179, 38, 30, 1.00)')
    expect(red.length).toBeGreaterThan(0)

    fireEvent.click(screen.getByRole('button', { name: 'OK' }))
    expect(runtime.store!.getState().away).toBeNull()
    expect(runtime.store!.getState().awaySummary).toBeNull()
  })
})

describe('homunculus exp while away (final review F3)', () => {
  it('shows the homunculus exp line in the party block and counts a party with only that as busy', () => {
    const c1 = runtime.store!.getState().state.characters.c1
    if (c1 === undefined) throw new Error('no c1')
    runtime.store!.setState((store) => ({ state: { ...store.state, characters: { ...store.state.characters, c1: { ...c1, homunculus: { name: 'Lif' } as never } } } }))
    const p1 = { ...emptyPartySummary(), homunculusExp: { c1: 4_200 }, homunculusLevels: { c1: 1 } }
    runtime.store!.setState({ awaySummary: { elapsedMs: 3_600_000, parties: { p1 } } })
    runtime.store!.getState().setAway({ awayMs: 3_600_000, coveredMs: 3_600_000, done: true })
    render(<AwaySummary />)
    expect(screen.getByTestId('away-p1').textContent).toContain('Homunculus Lif: +4,200 exp (+1 level)')
    expect(screen.queryByText('No party gained anything.')).toBeNull()
  })
})

describe('job changes done while away (stage 5 Task 13)', () => {
  it('shows "Done while you were away" with the change, and no "No party gained anything"', () => {
    const summary: CatchUpSummary = { elapsedMs: 3_600_000, parties: { p1: emptyPartySummary() }, jobChanges: [{ characterId: 'c2', job: 'Swordman', atMs: 1_000 }] }
    runtime.store!.setState({ awaySummary: summary })
    runtime.store!.getState().setAway({ awayMs: 3_600_000, coveredMs: 3_600_000, done: true })
    render(<AwaySummary />)
    const block = screen.getByTestId('away-job-changes')
    expect(block.textContent).toContain('Done while you were away')
    expect(block.textContent).toContain('Bob is now a Swordman')
    expect(screen.queryByText('No party gained anything.')).toBeNull()
  })
})

describe('a party with only job exp', () => {
  it('is listed, and "No party gained anything" is not said', () => {
    const p1 = { ...emptyPartySummary(), exp: { c1: { base: 0, job: 250 } } }
    runtime.store!.setState({ awaySummary: { elapsedMs: 600_000, parties: { p1, p2: emptyPartySummary() } } })
    runtime.store!.getState().setAway({ awayMs: 600_000, coveredMs: 600_000, done: true })
    render(<AwaySummary />)
    expect(screen.getByTestId('away-p1').textContent).toContain('Exp: 0 base / 250 job')
    expect(screen.getByTestId('away-p2').textContent).toContain('0 kills')
    expect(screen.getByText(/bank balance/).textContent).toContain('bank off')
    expect(screen.queryByText('No party gained anything.')).toBeNull()
  })
})

describe('the away path keeps the summary (store)', () => {
  it('catchUpSkip gives the very state skip gives, and adds up what the parties did', () => {
    const a = createGameStore(data, 11)
    const b = createGameStore(data, 11)
    for (const store of [a, b]) {
      store.getState().dispatch({ kind: 'createCharacter', name: 'Ann', gender: 'Male', hair: { style: 1, color: 0 } })
      store.getState().dispatch({ kind: 'setPartyMap', partyId: 'p1', map: 'prt_fild08' })
    }
    b.getState().beginAwaySummary()
    for (let n = 0; n < 10; n++) {
      a.getState().skip(60_000)
      b.getState().catchUpSkip(60_000)
    }
    expect(b.getState().state).toEqual(a.getState().state)
    const summary = b.getState().awaySummary!
    expect(summary.elapsedMs).toBe(600_000)
    expect(Object.keys(summary.parties)).toEqual(['p1'])
  })
})
