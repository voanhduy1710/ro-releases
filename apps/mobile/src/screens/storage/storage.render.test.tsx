// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Command } from '@ro-idle/game-core'
import type { StoreApi } from 'zustand/vanilla'
import type { GameStore } from '../../store/game-store.ts'

const runtime = vi.hoisted(() => ({ store: null as StoreApi<GameStore> | null, commands: [] as Command[], routes: [] as string[] }))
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
import { SEARCH_DELAY_MS } from './FilterBar.tsx'
import { StorageScreen } from './StorageScreen.tsx'

const data = getGameData()
const state = () => runtime.store!.getState().state

beforeEach(() => {
  runtime.store = createGameStore(data, 7)
  runtime.commands.length = 0
  runtime.routes.length = 0
  const store = runtime.store.getState()
  store.dispatch({ kind: 'createCharacter', name: 'Ann', gender: 'Female', hair: { style: 1, color: 0 } })
  store.dispatch({ kind: 'setDebug', on: true })
  store.dispatch({ kind: 'debugGiveItem', itemId: 909, amount: 150 }) // Jellopy
  store.dispatch({ kind: 'debugGiveItem', itemId: 914, amount: 20 }) // Fluff
  store.dispatch({ kind: 'debugGiveItem', itemId: 4001, amount: 1 }) // Poring Card
  store.dispatch({ kind: 'debugGiveItem', itemId: 1201, refine: 4, cards: [] }) // Knife
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('Storage screen additions (stage 4 Task 8)', () => {
  it('search waits 200 ms after typing before the list changes', () => {
    vi.useFakeTimers()
    render(<StorageScreen />)
    expect(screen.queryAllByText('Jellopy').length).toBeGreaterThan(0)
    fireEvent.change(screen.getByTestId('storage-search'), { target: { value: 'knife' } })
    expect(screen.queryAllByText('Jellopy').length).toBeGreaterThan(0)
    act(() => void vi.advanceTimersByTime(SEARCH_DELAY_MS))
    expect(screen.queryAllByText('Jellopy')).toHaveLength(0)
    expect(screen.getAllByText(/\+4 Knife/).length).toBeGreaterThan(0)
  })

  it('adds a rule for every plain item the filter shows (never the card), changes and removes one', () => {
    render(<StorageScreen />)
    fireEvent.click(screen.getByRole('tab', { name: 'Etc' }))
    fireEvent.click(screen.getByTestId('open-auto-sell'))
    fireEvent.change(screen.getByTestId('item-amount'), { target: { value: '100' } })
    fireEvent.click(screen.getByTestId('add-filter-rules'))
    expect(runtime.commands).toEqual([])
    expect(screen.getByText(/2 items from the Etc list: keep 100 of each/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Add 2' }))
    expect(screen.getByText('Added 2 rules.')).toBeTruthy()
    const added = runtime.commands.at(-1)
    expect(added?.kind).toBe('setAutoSellRules')
    const rules = added?.kind === 'setAutoSellRules' ? added.rules : []
    expect(rules).toContainEqual({ itemId: 909, keep: 100 })
    expect(rules).toContainEqual({ itemId: 914, keep: 100 })
    expect(rules.some((rule) => rule.itemId === 4001 || rule.itemId === 1201)).toBe(false)
    expect(state().account.autoSellRules).toEqual(rules)

    fireEvent.click(screen.getByTestId('rule-914'))
    fireEvent.change(screen.getByTestId('item-amount'), { target: { value: '5' } })
    fireEvent.click(screen.getByTestId('set-keep'))
    expect(state().account.autoSellRules).toContainEqual({ itemId: 914, keep: 5 })

    fireEvent.click(screen.getByTestId('drop-rule-909'))
    expect(state().account.autoSellRules.some((rule) => rule.itemId === 909)).toBe(false)
  })

  it('opens a piece: refine, cards, who wears it, and the ways to Refine and Cards', () => {
    const pieceId = Object.values(state().account.storage.pieces).find((piece) => piece.refine === 4)!.id
    expect(runtime.store!.getState().dispatch({ kind: 'equip', characterId: 'c1', pieceId })).toBeNull()
    render(<StorageScreen onOpenRoute={(route) => runtime.routes.push(route)} />)
    fireEvent.click(screen.getAllByText(/\+4 Knife/)[0]!)
    expect(screen.getByText('Refine: +4')).toBeTruthy()
    expect(screen.getByText('Worn by Ann')).toBeTruthy()
    expect(screen.getByText(/Cards: empty slot/)).toBeTruthy()
    fireEvent.click(screen.getByTestId('piece-refine'))
    expect(runtime.routes).toEqual([`/refine?piece=${pieceId}`])
    fireEvent.click(screen.getAllByText(/\+4 Knife/)[0]!)
    fireEvent.click(screen.getByTestId('piece-cards'))
    expect(runtime.routes.at(-1)).toBe(`/cards?piece=${pieceId}`)
  })

  it('asks before selling a refined piece: the refine is lost', () => {
    const pieceId = Object.values(state().account.storage.pieces).find((piece) => piece.refine === 4)!.id
    render(<StorageScreen />)
    fireEvent.click(screen.getAllByText(/\+4 Knife/)[0]!)
    fireEvent.click(screen.getByTestId('piece-sell'))
    expect(runtime.commands).toEqual([])
    expect(screen.getByText(/has \+4 refine/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /^Sell for/ }))
    expect(runtime.commands).toEqual([{ kind: 'sell', pieceId }])
    expect(state().account.storage.pieces[pieceId]).toBeUndefined()
  })
})
