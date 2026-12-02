// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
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
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }))
vi.mock('../../data/asset-index.ts', () => ({
  assetIndex: {
    bodySheet: () => null, headSheet: () => null, monsterSheet: () => null, itemIcon: () => null, skillIcon: () => null,
    uiPiece: (name: string) => ({ source: { uri: `https://assets.invalid/${name}.png` }, width: 4, height: 4 }), background: () => null, mapDisplayName: (map: string) => map
  }
}))
vi.mock('../../ui/art.tsx', async () => ({ ...(await vi.importActual('../../ui/art.tsx')), useBoxSize: () => ({ size: { width: 200, height: 20 }, onLayout: () => {} }) }))

import { getGameData } from '../../data/game-data.ts'
import { createGameStore } from '../../store/game-store.ts'
import { BossesScreen } from './BossesScreen.tsx'
import { dispatchRosterFixture } from '../../store/roster-fixture.ts'

const data = getGameData()
const BAPHOMET = 'prt_maze03:1039'
const store = () => runtime.store!.getState()

beforeEach(() => {
  runtime.store = createGameStore(data, 7)
  runtime.commands.length = 0
  expect(store().dispatch({ kind: 'createCharacter', name: 'Hunter', gender: 'Male', hair: { style: 1, color: 0 } })).toBeNull()
})
afterEach(cleanup)

describe('Bosses screen', () => {
  it('lists the 45 MVP timers with readable map names, alive, never killed', () => {
    render(<BossesScreen />)
    expect(screen.getAllByTestId(/^boss-/)).toHaveLength(45)
    const row = screen.getByTestId(`boss-${BAPHOMET}`)
    expect(row.textContent).toMatch(/Baphomet \(Lv \d+\)/)
    expect(row.textContent).toContain('prt_maze03')
    expect(row.textContent).toContain('Alive · Never killed')
  })

  it('the watch switch sends watchBoss to the real store', () => {
    render(<BossesScreen />)
    const toggle = screen.getByLabelText('Watch Baphomet on prt_maze03')
    fireEvent.click(toggle)
    expect(runtime.commands).toEqual([{ kind: 'watchBoss', key: BAPHOMET, watched: true }])
    expect(store().state.bosses[BAPHOMET]?.watched).toBe(true)
  })

  it('shows a dead boss: time left and last MVP', () => {
    const before = store().state
    store().replaceState({
      ...before,
      bosses: { [BAPHOMET]: { map: 'prt_maze03', mobId: 1039, respawnAtMs: before.clockMs + 3_720_000, lastKilledAtMs: before.clockMs, lastMvp: 'c1', watched: false } }
    })
    render(<BossesScreen />)
    expect(screen.getByTestId(`boss-${BAPHOMET}`).textContent).toContain('Back in 1 h 02 min · Last MVP: Hunter')
  })

  it('sends a party to hunt (huntBoss with the auto toggle) and calls the hunt off (cancelBossHunt)', () => {
    render(<BossesScreen />)
    fireEvent.click(screen.getByTestId(`open-${BAPHOMET}`))
    expect(screen.getByText('Hunt Baphomet')).toBeTruthy()
    fireEvent.click(screen.getByLabelText('Stay for every respawn'))
    fireEvent.click(screen.getByRole('button', { name: 'Send party' }))
    expect(runtime.commands).toEqual([{ kind: 'huntBoss', partyId: 'p1', key: BAPHOMET, auto: true }])
    expect(store().state.parties.p1?.bossOrder).toMatchObject({ key: BAPHOMET, auto: true })
    expect(screen.getAllByText(/Hunted now by|is on its way/).length).toBeGreaterThan(0)

    fireEvent.click(screen.getByRole('button', { name: 'Cancel hunt' }))
    expect(runtime.commands[1]).toEqual({ kind: 'cancelBossHunt', partyId: 'p1' })
    expect(store().state.parties.p1?.bossOrder ?? null).toBeNull()
  })

  it('asks before sending a party that is in a fight to a boss, and sends only on confirm', () => {
    const before = store().state
    const p1 = before.parties.p1!
    store().replaceState({ ...before, parties: { ...before.parties, p1: { ...p1, targetMap: 'prt_fild08', activity: { kind: 'fighting', nextEncounterAtMs: null }, background: emptyBackground(7), encounter: null } } })
    render(<BossesScreen />)
    fireEvent.click(screen.getByTestId(`open-${BAPHOMET}`))
    fireEvent.click(screen.getByRole('button', { name: 'Send party' }))
    expect(screen.getByText('Lose the fight?')).toBeTruthy()
    expect(screen.getByText(/loses it/).textContent).toContain('sending Hunter to hunt Baphomet')
    expect(runtime.commands).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(runtime.commands).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: 'Send party' }))
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    expect(runtime.commands).toHaveLength(1)
    expect(runtime.commands[0]).toMatchObject({ kind: 'huntBoss', partyId: 'p1' })
  })

  it('shows the engine refusal in its own words', () => {
    const before = store().state
    store().replaceState({ ...before, parties: { ...before.parties, p1: { ...before.parties.p1!, bossOrder: { key: BAPHOMET, thenMap: null, auto: false } } } })
    dispatchRosterFixture(runtime.store!, { kind: 'createCharacter', name: 'Second', gender: 'Male', hair: { style: 1, color: 0 } })
    const second = Object.keys(store().state.parties).find((id) => id !== 'p1')!
    render(<BossesScreen />)
    fireEvent.click(screen.getByTestId(`open-${BAPHOMET}`))
    fireEvent.click(screen.getByTestId(`hunt-party-${second}`))
    fireEvent.click(screen.getByRole('button', { name: 'Send party' }))
    const error = store().dispatch({ kind: 'huntBoss', partyId: second, key: BAPHOMET, auto: false })
    expect(error).not.toBeNull()
    expect(screen.getByText(error!.message)).toBeTruthy()
  })
})
