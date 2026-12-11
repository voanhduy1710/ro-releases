// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Command } from '@ro-idle/game-core'
import type { StoreApi } from 'zustand/vanilla'
import type { GameStore } from '../../store/game-store.ts'

const runtime = vi.hoisted(() => ({ store: null as StoreApi<GameStore> | null, commands: [] as Command[] }))
vi.mock('../../store/use-game.ts', async () => {
  const { useStore } = await import('zustand')
  const useGame = <T,>(selector: (store: GameStore) => T): T => useStore(runtime.store!, selector)
  return {
    gameStore: { getState: () => runtime.store!.getState() },
    useGame,
    useCharacter: (id: string) => useGame((store) => store.state.characters[id]),
    useParty: (id: string) => useGame((store) => store.state.parties[id]),
    dispatch: (command: Command) => {
      runtime.commands.push(command)
      return runtime.store!.getState().dispatch(command)
    }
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
    background: () => null,
    mapDisplayName: (map: string) => map
  }
}))
vi.mock('../../render/SpriteCanvas.tsx', () => ({ SpriteCanvas: () => null, spriteNowMs: () => 0 }))
vi.mock('../../ui/art.tsx', async () => ({
  ...(await vi.importActual('../../ui/art.tsx')),
  useBoxSize: () => ({ size: { width: 200, height: 20 }, onLayout: () => {} })
}))

import { getGameData } from '../../data/game-data.ts'
import { createGameStore } from '../../store/game-store.ts'
import { dispatchRosterFixture } from '../../store/roster-fixture.ts'
import { LookScope } from '../../ui/look.tsx'
import { CompactStatusGrid, usesCompactGrid } from './CompactStatusGrid.tsx'
import { PartyChips } from './PartyChips.tsx'
import { emptyScene } from './scene-model.ts'

const data = getGameData()
const make = (name: string): Command => ({ kind: 'createCharacter', name, gender: 'Male', hair: { style: 1, color: 0 } })

beforeEach(() => {
  runtime.store = createGameStore(data, 7)
  runtime.commands.length = 0
})
afterEach(cleanup)

describe('Fight screen party chips (stage 4 Task 9, Task 2.5)', () => {
  it('shows every party, marks a held one red, and switching the watched party sends no command', () => {
    for (const name of ['Ann', 'Bob', 'Cid']) dispatchRosterFixture(runtime.store!, make(name))
    runtime.store!.getState().watch('p1')
    const before = runtime.store!.getState().state
    runtime.store!.getState().replaceState({ ...before, parties: { ...before.parties, p2: { ...before.parties.p2!, activity: { kind: 'held', reason: 'restockFailed' } } } })
    render(
      <LookScope surface="fight">
        <PartyChips />
      </LookScope>
    )
    expect(screen.getByTestId('switch-p1').getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByTestId('switch-p3').getAttribute('aria-pressed')).toBe('false')
    expect(screen.getByTestId('switch-p2').textContent).toContain('Held')
    expect(screen.getByTestId('switch-p1').textContent).not.toContain('Held')
    fireEvent.click(screen.getByTestId('switch-p3'))
    expect(runtime.store!.getState().watchPartyId).toBe('p3')
    expect(screen.getByTestId('switch-p3').getAttribute('aria-pressed')).toBe('true')
    expect(runtime.commands).toEqual([])
  })

  it('is shown with a single party too', () => {
    runtime.store!.getState().dispatch(make('Solo'))
    render(<PartyChips />)
    expect(screen.getByTestId('switch-p1')).toBeTruthy()
  })

  it('does not show empty parties even before a save is normalized', () => {
    for (const name of ['Ann', 'Bob']) dispatchRosterFixture(runtime.store!, make(name))
    runtime.store!.getState().dispatch({ kind: 'createParty', name: 'Empty' })
    render(<PartyChips />)
    expect(screen.getByTestId('switch-p1')).toBeTruthy()
    expect(screen.getByTestId('switch-p2')).toBeTruthy()
    expect(screen.queryByTestId('switch-p3')).toBeNull()
  })
})

describe('compact status grid (stage 4 Task 9)', () => {
  it('appears at 5 members and not at 4', () => {
    expect(usesCompactGrid(4)).toBe(false)
    expect(usesCompactGrid(5)).toBe(true)
  })

  it('shows a cell per member with HP and SP bars; a tap opens the full row', () => {
    for (const name of ['A1', 'A2', 'A3', 'A4', 'A5']) dispatchRosterFixture(runtime.store!, make(name))
    for (const id of ['c2', 'c3', 'c4', 'c5']) runtime.store!.getState().dispatch({ kind: 'assignToParty', characterId: id, partyId: 'p1' })
    const party = runtime.store!.getState().state.parties.p1!
    expect(party.members).toHaveLength(5)
    render(
      <LookScope surface="fight">
        <CompactStatusGrid party={party} scene={emptyScene('p1')} />
      </LookScope>
    )
    for (const id of party.members) expect(screen.getByTestId(`cell-${id}`)).toBeTruthy()
    expect(screen.getAllByRole('progressbar')).toHaveLength(10)
    fireEvent.click(screen.getByTestId('cell-c3'))
    // The full row adds its HP and SP gauges and the exp bar.
    expect(screen.getAllByRole('progressbar')).toHaveLength(13)
    expect(screen.getAllByText(/Novice Lv 1/).length).toBeGreaterThan(0)
    // Compact cells show just a percent; the opened full row shows the numbers.
    expect(screen.getByTestId('cell-exp-c1').textContent).toMatch(/^\d+%$/)
    expect(screen.getByTestId('exp-text').textContent).toMatch(/^[\d,]+ \/ [\d,]+ · \d+%$/)
  })
})
