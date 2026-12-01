// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Command } from '@ro-idle/game-core'
import type { StoreApi } from 'zustand/vanilla'
import type { GameStore } from '../../store/game-store.ts'

const runtime = vi.hoisted(() => ({ store: null as StoreApi<GameStore> | null, commands: [] as Command[], routes: [] as string[], queries: 0 }))
// Counts the storage queries the screen runs (the 55k-entry cost the refresh gate is there to save).
vi.mock('@ro-idle/game-core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@ro-idle/game-core')>()
  return {
    ...actual,
    queryStorage: (...args: Parameters<typeof actual.queryStorage>) => {
      runtime.queries++
      return actual.queryStorage(...args)
    }
  }
})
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
    background: () => null, mapDisplayName: (map: string) => map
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
import { STORAGE_PAGE_SIZE, StorageScreen } from './StorageScreen.tsx'

const data = getGameData()
const state = () => runtime.store!.getState().state

beforeEach(() => {
  runtime.store = createGameStore(data, 7)
  runtime.commands.length = 0
  runtime.routes.length = 0
  runtime.queries = 0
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

const wornIds = () => new Set(Object.values(state().characters).flatMap((character) => Object.values(character.equipment)))

describe('Storage: sell many at once (owner 2026-12-01)', () => {
  it('Etc tab, select all, one confirm with the zeny total, one sellMany', () => {
    render(<StorageScreen />)
    fireEvent.click(screen.getByTestId('open-sell-many'))
    fireEvent.click(screen.getByRole('tab', { name: 'Etc' }))
    fireEvent.click(screen.getByTestId('sell-select-all'))
    const each = (id: number) => data.item(id)!.sell
    const total = 150 * each(909) + 20 * each(914)
    expect(screen.getByTestId('sell-many').textContent).toBe(`Sell 170 items · ${total.toLocaleString('en-US')}z`)
    const zenyBefore = state().account.zeny
    fireEvent.click(screen.getByTestId('sell-many'))
    expect(screen.getByTestId('sell-confirm-text').textContent).toBe(`Sell 2 stacks (170 items) for ${total.toLocaleString('en-US')}z?`)
    fireEvent.click(screen.getByRole('button', { name: `Sell for ${total.toLocaleString('en-US')}z` }))
    expect(runtime.commands.filter((command) => command.kind === 'sellMany')).toHaveLength(1)
    expect(state().account.storage.stacks[909]).toBeUndefined()
    expect(state().account.storage.stacks[914]).toBeUndefined()
    expect(state().account.storage.stacks[4001]).toBe(1)
    expect(state().account.zeny - zenyBefore).toBe(total)
    expect(screen.getByTestId('sell-note').textContent).toBe(`Sold 170 items for ${total.toLocaleString('en-US')}z.`)
  })

  it('a tap picks a row instead of opening it; up to a price each', () => {
    render(<StorageScreen />)
    fireEvent.click(screen.getByTestId('open-sell-many'))
    fireEvent.click(screen.getAllByText('Fluff')[0]!)
    expect(screen.queryByText('Sell 1')).toBeNull()
    expect(screen.getByText('☑ ×20')).toBeTruthy()
    expect(screen.getByText('☐ ×150')).toBeTruthy()
    expect(screen.getByTestId('sell-many').textContent).toBe(`Sell 20 items · ${(20 * data.item(914)!.sell).toLocaleString('en-US')}z`)
    fireEvent.click(screen.getByTestId('sell-clear'))
    fireEvent.change(screen.getByTestId('sell-max-each'), { target: { value: String(data.item(909)!.sell) } })
    fireEvent.click(screen.getByTestId('sell-select-all'))
    // Only what pays at most that much each (Jellopy, the cheapest).
    expect(screen.getByTestId('sell-many').textContent).toMatch(/^Sell 150 items · /)
  })

  it('a piece of gear: "Sell all plain Knife" sells every plain unworn one, keeps the +4 and the worn one', () => {
    const store = runtime.store!.getState()
    for (let n = 0; n < 3; n++) store.dispatch({ kind: 'debugGiveItem', itemId: 1201 })
    const knives = () => Object.values(state().account.storage.pieces).filter((piece) => piece.itemId === 1201)
    const worn = wornIds()
    const keep = knives().filter((piece) => piece.refine > 0 || worn.has(piece.id)).map((piece) => piece.id)
    const plain = knives().filter((piece) => piece.refine === 0 && piece.cards.length === 0 && !worn.has(piece.id))
    expect(plain.length).toBeGreaterThanOrEqual(3)
    render(<StorageScreen />)
    fireEvent.click(screen.getAllByText('Knife [3]')[0]!)
    fireEvent.click(screen.getByTestId('piece-sell-all'))
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^Sell ${plain.length} for `) }))
    expect(runtime.commands.at(-1)).toMatchObject({ kind: 'sellMany', stacks: [] })
    expect(knives().map((piece) => piece.id).sort()).toEqual(keep.sort())
  })

  it('never sells worn gear; refined gear only with the extra tick', () => {
    render(<StorageScreen />)
    fireEvent.click(screen.getByTestId('open-sell-many'))
    fireEvent.click(screen.getByRole('tab', { name: 'Equipment' }))
    fireEvent.click(screen.getByTestId('sell-select-all'))
    const refinedId = Object.values(state().account.storage.pieces).find((piece) => piece.refine === 4)!.id
    // Without the tick: the +4 Knife and worn starter gear are not picked.
    fireEvent.click(screen.getByTestId('sell-special'))
    fireEvent.click(screen.getByTestId('sell-select-all'))
    fireEvent.click(screen.getByTestId('sell-many'))
    expect(screen.getByTestId('sell-confirm-text').textContent).toMatch(/^Sell \d+ piece/)
    fireEvent.click(screen.getAllByRole('button').find((button) => /^Sell for /.test(button.textContent ?? ''))!)
    const sold = runtime.commands.find((command) => command.kind === 'sellMany')
    expect(sold).toMatchObject({ kind: 'sellMany', refinedOrCarded: true })
    expect(state().account.storage.pieces[refinedId]).toBeUndefined()
    for (const id of wornIds()) if (id !== undefined) expect(state().account.storage.pieces[id]).toBeDefined()
  })
})
