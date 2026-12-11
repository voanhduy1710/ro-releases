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
    dispatch: (command: Parameters<GameStore['dispatch']>[0]) => runtime.store!.getState().dispatch(command),
    useGame: <T,>(selector: (store: GameStore) => T): T => useStore(runtime.store!, selector)
  }
})
const router = vi.hoisted(() => ({ push: vi.fn() }))
vi.mock('expo-router', () => ({ useRouter: () => ({ push: router.push, replace: () => {}, back: () => {}, canGoBack: () => false }) }))
const prefs = vi.hoisted(() => ({ reduceAnimations: false }))
vi.mock('../../ui/preferences.ts', () => ({ useVisualPreferences: () => ({ reduceAnimations: prefs.reduceAnimations, damageNumbers: false }) }))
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

describe('welcome back sheet (Task 6.2)', () => {
  it('shows progress and keeps Continue disabled until the time away is worked out', () => {
    runtime.store!.getState().setAway({ awayMs: 3_600_000, coveredMs: 60_000, done: false })
    render(<AwaySummary />)
    expect(screen.getByText('Working out 1 min of 1 h 00 min…')).toBeTruthy()
    const button = screen.getByRole('button', { name: 'Continue' })
    expect(button.getAttribute('aria-disabled')).toBe('true')
    fireEvent.click(button)
    // The × is hidden until the time away is worked out.
    expect(screen.queryAllByRole('button', { name: 'Close' })).toHaveLength(0)
    expect(runtime.store!.getState().away).not.toBeNull()
  })

  it('a held party gets a "Resume" strip first; Resume sends resumeParty', () => {
    runtime.store!.setState((store) => ({
      state: { ...store.state, parties: { ...store.state.parties, p1: { ...store.state.parties.p1!, activity: { kind: 'held', reason: 'wipes' }, wipeStreak: 3 } } }
    }))
    runtime.store!.setState({ awaySummary: { elapsedMs: 3_600_000, parties: { p1: { ...emptyPartySummary(), wipes: 3, alerts: [{ kind: 'held', atMs: 1_000 }] } } } })
    runtime.store!.getState().setAway({ awayMs: 3_600_000, coveredMs: 3_600_000, done: true })
    render(<AwaySummary />)
    const needs = screen.getByTestId('away-needs')
    expect(needs.textContent).toMatch(/is held after 3 wipes/)
    fireEvent.click(screen.getByRole('button', { name: 'Resume' }))
    expect(runtime.store!.getState().state.parties.p1?.activity.kind).not.toBe('held')
    // The sheet stays open: Continue closes it.
    expect(runtime.store!.getState().away).not.toBeNull()
  })

  it('a route action closes the sheet, then goes there', () => {
    router.push.mockClear()
    runtime.store!.setState((store) => ({ state: { ...store.state, characters: { ...store.state.characters, c1: { ...store.state.characters.c1!, statPoints: 5 } } } }))
    runtime.store!.setState({ awaySummary: { elapsedMs: 600_000, parties: { p1: { ...emptyPartySummary(), levelUps: [{ characterId: 'c1', kind: 'base', from: 1, to: 2 }] } } } })
    runtime.store!.getState().setAway({ awayMs: 600_000, coveredMs: 600_000, done: true })
    render(<AwaySummary />)
    fireEvent.click(screen.getByRole('button', { name: 'Spend' }))
    expect(runtime.store!.getState().away).toBeNull()
    expect(router.push).toHaveBeenCalledWith(expect.stringMatching(/^\/character\?tab=status&id=c1&/))
  })

  it('one card per party: tiles, drops merged as icons, no zero zeny; Continue closes it and drops the summary', () => {
    const p1 = { ...emptyPartySummary(), kills: 42, exp: { c1: { base: 1_200, job: 800 } }, drops: { 1501: 7, 1503: 3, 4001: 1 } }
    runtime.store!.setState({ awaySummary: { elapsedMs: 3_600_000, parties: { p1 } } })
    runtime.store!.getState().setAway({ awayMs: 3_600_000, coveredMs: 3_600_000, done: true })
    render(<AwaySummary />)
    const card = screen.getByTestId('away-p1')
    expect(screen.getByTestId('away-p1-base').textContent).toContain('1,200')
    expect(screen.getByTestId('away-p1-job').textContent).toContain('800')
    expect(screen.getByTestId('away-p1-kills').textContent).toContain('42')
    expect(screen.queryByTestId('away-p1-zeny')).toBeNull()
    expect(card.textContent).not.toMatch(/Zeny: \+0/)
    expect(card.textContent).toContain('×10')
    expect(card.textContent).not.toContain('×7')
    expect(screen.getByText(/Every party carried on/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    expect(runtime.store!.getState().away).toBeNull()
    expect(runtime.store!.getState().awaySummary).toBeNull()
  })

  it('says trips, deaths and wipes on the card, and the top line is a polite live region', () => {
    const p1 = { ...emptyPartySummary(), kills: 5, townTrips: 2, deaths: 4, wipes: 3, exp: { c1: { base: 1, job: 1 } } }
    runtime.store!.setState({ awaySummary: { elapsedMs: 600_000, parties: { p1 } } })
    runtime.store!.getState().setAway({ awayMs: 600_000, coveredMs: 600_000, done: true })
    render(<AwaySummary />)
    expect(screen.getByTestId('away-p1').textContent).toContain('2 town trips · 4 deaths · 3 wipes')
    expect(screen.getByTestId('away-line').getAttribute('aria-live')).toBe('polite')
  })

  it('shows zeny when some was earned or spent', () => {
    const p1 = { ...emptyPartySummary(), zenyEarned: 1_240, zenySpent: 300 }
    runtime.store!.setState({ awaySummary: { elapsedMs: 600_000, parties: { p1 } } })
    runtime.store!.getState().setAway({ awayMs: 600_000, coveredMs: 600_000, done: true })
    render(<AwaySummary />)
    expect(screen.getByTestId('away-p1-zeny').textContent).toContain('+1,240 z')
    expect(screen.getByTestId('away-p1-zeny').textContent).toContain('−300 z')
  })

  it('does not slide in under Reduce animations', () => {
    prefs.reduceAnimations = true
    try {
      runtime.store!.getState().setAway({ awayMs: 600_000, coveredMs: 0, done: false })
      render(<AwaySummary />)
      expect((screen.getByTestId('away-sheet-panel') as HTMLElement).style.transform).toBe('')
    } finally {
      prefs.reduceAnimations = false
    }
  })

  it('with no party, "Every party carried on" is not said (bug 9)', () => {
    runtime.store!.setState((store) => ({ state: { ...store.state, parties: {} } }))
    runtime.store!.setState({ awaySummary: { elapsedMs: 600_000, parties: {} } })
    runtime.store!.getState().setAway({ awayMs: 600_000, coveredMs: 600_000, done: true })
    render(<AwaySummary />)
    expect(screen.getByText('You were away for 10 min.')).toBeTruthy()
    expect(screen.queryByText(/Every party carried on/)).toBeNull()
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
  it('lists the change under "Needs you", and no "No party gained anything"', () => {
    const summary: CatchUpSummary = { elapsedMs: 3_600_000, parties: { p1: emptyPartySummary() }, jobChanges: [{ characterId: 'c2', job: 'Swordman', atMs: 1_000 }] }
    runtime.store!.setState({ awaySummary: summary })
    runtime.store!.getState().setAway({ awayMs: 3_600_000, coveredMs: 3_600_000, done: true })
    render(<AwaySummary />)
    const block = screen.getByTestId('away-needs')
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
    expect(screen.getByTestId('away-p1-base').textContent).toContain('0')
    expect(screen.getByTestId('away-p1-job').textContent).toContain('250')
    expect(screen.getByTestId('away-p2-kills').textContent).toContain('0')
    expect(screen.queryByText(/bank balance/)).toBeNull()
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
