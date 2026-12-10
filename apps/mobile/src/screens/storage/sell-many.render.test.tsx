// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Profiler } from 'react'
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
    useFeed: () => useGame((store) => store.feed),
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
import { SELL_BAR_HEIGHT } from './SellManyBar.tsx'
import { STORAGE_PAGE_SIZE, STORAGE_REFRESH_MS, StorageScreen } from './StorageScreen.tsx'
import { toastStore } from '../../ui/toast-store.ts'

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
  it('one tap picks all 100 copies beyond the first page; a quantity keeps the other 75', () => {
    runtime.store!.getState().dispatch({ kind: 'debugGiveItem', itemId: 2262, amount: 100 })
    render(<StorageScreen inventory />)
    fireEvent.click(screen.getByRole('button', { name: 'Armor' }))
    fireEvent.click(screen.getByTestId('open-sell-many'))
    const row = screen.getAllByRole('button').find((button) => button.textContent?.includes('Clown Nose') && button.textContent.includes('×100'))!
    fireEvent.click(row)
    expect(screen.getByTestId('sell-many-summary').textContent).toMatch(/^100 items/)
    const copy = Object.values(state().account.storage.pieces).find((piece) => piece.itemId === 2262)!
    fireEvent.click(screen.getByTestId(`quantity-p:${copy.id}`))
    fireEvent.change(screen.getByTestId('selection-quantity'), { target: { value: '25' } })
    fireEvent.click(screen.getByRole('button', { name: 'Select' }))
    expect(screen.getByTestId('sell-many-summary').textContent).toMatch(/^25 items/)
    fireEvent.click(screen.getByTestId('sell-many'))
    fireEvent.click(screen.getByRole('button', { name: /^Sell for/ }))
    expect(Object.values(state().account.storage.pieces).filter((piece) => piece.itemId === 2262)).toHaveLength(75)
  })

  it('moves chosen quantities of several stacks with one confirmation and one atomic command', () => {
    for (const itemId of [501, 502]) runtime.store!.getState().dispatch({ kind: 'debugGiveItem', itemId, amount: 20 })
    render(<StorageScreen inventory />)
    fireEvent.click(screen.getByTestId('open-sell-many'))
    for (const [itemId, amount] of [[501, 3], [502, 4]]) {
      fireEvent.click(screen.getByTestId(`quantity-s:${itemId}`))
      fireEvent.change(screen.getByTestId('selection-quantity'), { target: { value: String(amount) } })
      fireEvent.click(screen.getByRole('button', { name: 'Select' }))
    }
    fireEvent.click(screen.getByTestId('move-many'))
    expect(screen.getByText(/Move 7 items from shared storage/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Move' }))
    expect(runtime.commands.filter((command) => command.kind === 'carryMany')).toHaveLength(1)
    expect(state().characters.c1!.carried).toMatchObject({ 501: 3, 502: 4 })
    expect(state().account.storage.stacks).toMatchObject({ 501: 17, 502: 16 })
  })

  it('does not silently add incoming drops to a sale that is already confirmed on screen', () => {
    render(<StorageScreen inventory />)
    fireEvent.click(screen.getByRole('button', { name: 'Misc' }))
    fireEvent.click(screen.getByTestId('open-sell-many'))
    fireEvent.click(screen.getAllByText('Jellopy')[0]!)
    fireEvent.click(screen.getByTestId('sell-many'))
    act(() => void runtime.store!.getState().dispatch({ kind: 'debugGiveItem', itemId: 909, amount: 50 }))
    fireEvent.click(screen.getByRole('button', { name: /^Sell for/ }))
    expect(state().account.storage.stacks[909]).toBe(50)
    expect(runtime.commands.find((command) => command.kind === 'sellMany')).toMatchObject({ stacks: [{ itemId: 909, amount: 150 }] })
  })
  it('Etc tab, select all, one confirm with the zeny total, one sellMany', () => {
    render(<StorageScreen inventory />)
    fireEvent.click(screen.getByRole('button', { name: 'Misc' }))
    fireEvent.click(screen.getByTestId('open-sell-many'))
    fireEvent.click(screen.getByRole('button', { name: 'Misc' }))
    fireEvent.click(screen.getByTestId('sell-select-all'))
    const each = (id: number) => data.item(id)!.sell
    const total = 150 * each(909) + 20 * each(914)
    expect(screen.getByTestId('sell-many-summary').textContent).toBe(`170 items · ${total.toLocaleString('en-US')} z`)
    const zenyBefore = state().account.zeny
    fireEvent.click(screen.getByTestId('sell-many'))
    expect(screen.getByTestId('sell-confirm-text').textContent).toBe(`Sell 2 stacks (170 items) for ${total.toLocaleString('en-US')} z?`)
    fireEvent.click(screen.getByRole('button', { name: `Sell for ${total.toLocaleString('en-US')} z` }))
    expect(runtime.commands.filter((command) => command.kind === 'sellMany')).toHaveLength(1)
    expect(state().account.storage.stacks[909]).toBeUndefined()
    expect(state().account.storage.stacks[914]).toBeUndefined()
    expect(state().account.storage.stacks[4001]).toBe(1)
    expect(state().account.zeny - zenyBefore).toBe(total)
    expect(toastStore.getState().current).toMatchObject({ text: `Sold 170 items for ${total.toLocaleString('en-US')} z`, tone: 'good' })
  })

  it('a tap picks a row instead of opening it; up to a price each', () => {
    render(<StorageScreen inventory />)
    fireEvent.click(screen.getByRole('button', { name: 'Misc' }))
    fireEvent.click(screen.getByTestId('open-sell-many'))
    fireEvent.click(screen.getAllByText('Fluff')[0]!)
    expect(screen.queryByText('Sell 1')).toBeNull()
    expect(screen.getByText('☑ ×20')).toBeTruthy()
    expect(screen.getByText('☐ ×150')).toBeTruthy()
    expect(screen.getByTestId('sell-many-summary').textContent).toBe(`20 items · ${(20 * data.item(914)!.sell).toLocaleString('en-US')} z`)
    fireEvent.click(screen.getByTestId('sell-clear'))
    fireEvent.change(screen.getByTestId('sell-max-each'), { target: { value: String(data.item(909)!.sell) } })
    fireEvent.click(screen.getByTestId('sell-select-all'))
    // Only what pays at most that much each (Jellopy, the cheapest).
    expect(screen.getByTestId('sell-many-summary').textContent).toMatch(/^150 items · /)
  })

  it('a piece of gear: "Sell all plain Knife" sells every plain unworn one, keeps the +4 and the worn one', () => {
    const store = runtime.store!.getState()
    for (let n = 0; n < 3; n++) store.dispatch({ kind: 'debugGiveItem', itemId: 1201 })
    const knives = () => Object.values(state().account.storage.pieces).filter((piece) => piece.itemId === 1201)
    const worn = wornIds()
    const keep = knives().filter((piece) => piece.refine > 0 || worn.has(piece.id)).map((piece) => piece.id)
    const plain = knives().filter((piece) => piece.refine === 0 && piece.cards.length === 0 && !worn.has(piece.id))
    expect(plain.length).toBeGreaterThanOrEqual(3)
    render(<StorageScreen inventory />)
    fireEvent.click(screen.getByRole('button', { name: 'Misc' }))
    fireEvent.click(screen.getByRole('button', { name: 'Weapon' }))
    fireEvent.click(screen.getAllByText('Knife [3]')[0]!)
    fireEvent.click(screen.getByTestId('piece-sell-all'))
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^Sell ${plain.length} for `) }))
    expect(runtime.commands.at(-1)).toMatchObject({ kind: 'sellMany', stacks: [] })
    expect(knives().map((piece) => piece.id).sort()).toEqual(keep.sort())
  })

  it('with the extra tick on, tapping the plain copies does not also pick the +4 copy of the same item', () => {
    for (let n = 0; n < 3; n++) runtime.store!.getState().dispatch({ kind: 'debugGiveItem', itemId: 1201 })
    render(<StorageScreen inventory />)
    fireEvent.click(screen.getByTestId('open-sell-many'))
    fireEvent.click(screen.getByRole('button', { name: 'Weapon' }))
    fireEvent.click(screen.getByTestId('sell-special'))
    const plainRow = screen.getAllByRole('button').find((button) => button.textContent?.includes('Knife') && button.textContent.includes('×3'))!
    fireEvent.click(plainRow)
    expect(screen.getByTestId('sell-many-summary').textContent).toMatch(/^3 items/)
    const refined = Object.values(state().account.storage.pieces).find((piece) => piece.refine === 4)!
    // Its own row still picks it on its own.
    fireEvent.click(screen.getAllByRole('button').find((button) => button.textContent?.includes('+4'))!)
    expect(screen.getByTestId('sell-many-summary').textContent).toMatch(/^4 items/)
    fireEvent.click(screen.getByTestId('sell-many'))
    fireEvent.click(screen.getAllByRole('button').find((button) => /^Sell for /.test(button.textContent ?? ''))!)
    expect(state().account.storage.pieces[refined.id]).toBeUndefined()
  })

  it('never sells worn gear; refined gear only with the extra tick', () => {
    render(<StorageScreen inventory />)
    fireEvent.click(screen.getByRole('button', { name: 'Misc' }))
    fireEvent.click(screen.getByTestId('open-sell-many'))
    fireEvent.click(screen.getByRole('button', { name: 'Weapon' }))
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

const BARREN_TRUNK = 1068
const aimAtArcher = () => runtime.store!.setState((now) => ({ state: { ...now.state, characters: { ...now.state.characters, c1: { ...now.state.characters.c1!, jobGoal: 'Archer' } } } }))
const zenyOf = (n: number) => `${n.toLocaleString('en-US')} z`
const isDisabled = (element: HTMLElement) => element.getAttribute('aria-disabled') === 'true'

describe('Sell loot: one tap (Task 5.3, Review Focus 4)', () => {
  // The Novice's next jobs ask for up to 20 Jellopy (Swordman) and 20 Fluff (Acolyte): those are kept even with no goal.
  it('sells only the loot above what a next job asks for, with one sellMany and a toast', () => {
    runtime.store!.getState().dispatch({ kind: 'debugGiveItem', itemId: 984, amount: 2 }) // Oridecon
    const total = 130 * data.item(909)!.sell
    render(<StorageScreen />)
    const button = screen.getByTestId('sell-loot')
    expect(button.textContent).toBe(`Sell loot · ${zenyOf(total)}`)
    fireEvent.click(button)
    expect(screen.getByTestId('sell-loot-confirm').textContent).toBe(`Sell 130 items for ${zenyOf(total)}? Cards, equipment, refine ores, supplies your characters use and what a next job asks for are kept.`)
    const zenyBefore = state().account.zeny
    fireEvent.click(screen.getByRole('button', { name: `Sell for ${zenyOf(total)}` }))
    expect(runtime.commands.filter((command) => command.kind === 'sellMany')).toEqual([{ kind: 'sellMany', stacks: [{ itemId: 909, amount: 130 }], pieceIds: [] }])
    expect(state().account.zeny - zenyBefore).toBe(total)
    expect(state().account.storage.stacks).toMatchObject({ 909: 20, 914: 20, 984: 2, 4001: 1 })
    expect(Object.values(state().account.storage.pieces).some((piece) => piece.itemId === 1201 && piece.refine === 4)).toBe(true)
    expect(toastStore.getState().current).toMatchObject({ text: `Sold 130 items for ${zenyOf(total)}`, tone: 'good' })
  })

  it('keeps what a job goal asks for: 13 Barren Trunk for Archer, the 7 over that sell', () => {
    runtime.store!.getState().dispatch({ kind: 'debugGiveItem', itemId: BARREN_TRUNK, amount: 20 })
    aimAtArcher()
    render(<StorageScreen />)
    fireEvent.click(screen.getByTestId('sell-loot'))
    fireEvent.click(screen.getByRole('button', { name: /^Sell for / }))
    expect(runtime.commands.find((command) => command.kind === 'sellMany')).toMatchObject({ stacks: [{ itemId: 909, amount: 130 }, { itemId: BARREN_TRUNK, amount: 7 }] })
    expect(state().account.storage.stacks[BARREN_TRUNK]).toBe(13)
  })

  it('keeps a restock item: 50 Blue Gemstone with a restock rule on it stay (fix F1)', () => {
    const BLUE_GEMSTONE = 717
    runtime.store!.getState().dispatch({ kind: 'debugGiveItem', itemId: BLUE_GEMSTONE, amount: 50 })
    runtime.store!.setState((now) => ({ state: { ...now.state, characters: { ...now.state.characters, c1: { ...now.state.characters.c1!, restock: [{ itemId: BLUE_GEMSTONE, amount: 30 }] } } } }))
    render(<StorageScreen />)
    fireEvent.click(screen.getByTestId('sell-loot'))
    fireEvent.click(screen.getByRole('button', { name: /^Sell for / }))
    expect(runtime.commands.find((command) => command.kind === 'sellMany')).toMatchObject({ stacks: [{ itemId: 909, amount: 130 }] })
    expect(state().account.storage.stacks[BLUE_GEMSTONE]).toBe(50)
  })

  it('nothing to sell: disabled with the reason, no confirm', () => {
    runtime.store!.getState().dispatch({ kind: 'sellMany', stacks: [{ itemId: 909, amount: 130 }], pieceIds: [] })
    render(<StorageScreen />)
    const button = screen.getByTestId('sell-loot')
    expect(button.textContent).toBe('Sell loot · Nothing to sell')
    expect(isDisabled(button)).toBe(true)
    fireEvent.click(button)
    expect(screen.queryByTestId('sell-loot-confirm')).toBeNull()
  })

  it('a drop after the confirm: still sells the confirmed amounts, not more', () => {
    render(<StorageScreen />)
    fireEvent.click(screen.getByTestId('sell-loot'))
    act(() => void runtime.store!.getState().dispatch({ kind: 'debugGiveItem', itemId: 909, amount: 50 }))
    fireEvent.click(screen.getByRole('button', { name: /^Sell for / }))
    expect(runtime.commands.filter((command) => command.kind === 'sellMany')).toEqual([{ kind: 'sellMany', stacks: [{ itemId: 909, amount: 130 }], pieceIds: [] }])
    expect(state().account.storage.stacks[909]).toBe(70)
    expect(toastStore.getState().current).toMatchObject({ text: `Sold 130 items for ${zenyOf(130 * data.item(909)!.sell)}`, tone: 'good' })
  })

  it('a job keep that rises after the confirm makes the sale smaller', () => {
    const TRUNK = 1019 // Archer -> Bard asks 60; a Novice's next jobs ask none
    runtime.store!.getState().dispatch({ kind: 'debugGiveItem', itemId: TRUNK, amount: 100 })
    render(<StorageScreen />)
    fireEvent.click(screen.getByTestId('sell-loot'))
    act(() => runtime.store!.setState((now) => ({ state: { ...now.state, characters: { ...now.state.characters, c1: { ...now.state.characters.c1!, job: 'Archer' } } } })))
    fireEvent.click(screen.getByRole('button', { name: /^Sell for / }))
    // Jellopy: confirmed 130, an Archer keeps 3 now (147 free): 130. Trunk: confirmed 100, 60 kept now: 40.
    expect(runtime.commands.find((command) => command.kind === 'sellMany')).toMatchObject({ stacks: [{ itemId: 909, amount: 130 }, { itemId: TRUNK, amount: 40 }] })
    expect(state().account.storage.stacks[TRUNK]).toBe(60)
    expect(toastStore.getState().current?.text).toMatch(/^Sold 170 items for /)
  })

  it('the loot is gone when the sale is tapped: no sale, the "changed" message', () => {
    render(<StorageScreen />)
    fireEvent.click(screen.getByTestId('sell-loot'))
    act(() => void runtime.store!.getState().dispatch({ kind: 'sellMany', stacks: [{ itemId: 909, amount: 150 }], pieceIds: [] }))
    fireEvent.click(screen.getByRole('button', { name: /^Sell for / }))
    expect(runtime.commands.filter((command) => command.kind === 'sellMany')).toHaveLength(0)
    expect(toastStore.getState().current).toMatchObject({ text: 'The items or prices changed. Review and confirm again.', tone: 'bad' })
  })
})

describe('Sell many: the bottom selection bar (Task 5.3)', () => {
  it('is a 64 dp bar under the list, which stays on screen', () => {
    expect(SELL_BAR_HEIGHT).toBe(64)
    render(<StorageScreen />)
    fireEvent.click(screen.getByTestId('open-sell-many'))
    fireEvent.click(screen.getAllByText('Jellopy')[0]!)
    const bar = screen.getByTestId('sell-many-bar')
    expect(bar.contains(screen.getByTestId('sell-many'))).toBe(true)
    expect(bar.contains(screen.getByTestId('sell-many-summary'))).toBe(true)
    const row = screen.getAllByText('Fluff')[0]!
    expect(row.compareDocumentPosition(bar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    // Sell loot gives way to the bar while picking.
    expect(screen.queryByTestId('sell-loot')).toBeNull()
  })

  it('a selected job item adds a warning line to the confirm', () => {
    runtime.store!.getState().dispatch({ kind: 'debugGiveItem', itemId: BARREN_TRUNK, amount: 6 })
    aimAtArcher()
    render(<StorageScreen />)
    fireEvent.click(screen.getByTestId('open-sell-many'))
    // Jellopy that a Novice's next jobs ask for (20), with no goal on it: selling all of it now warns too (fix F3).
    fireEvent.click(screen.getAllByText('Jellopy')[0]!)
    fireEvent.click(screen.getByTestId('sell-many'))
    expect(screen.getByTestId('sell-job-warning').textContent).toBe('Kept for a job change or supplies: Jellopy (20). They will be sold too.')
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    fireEvent.click(screen.getAllByText('Jellopy')[0]!)
    fireEvent.click(screen.getAllByText('Barren Trunk')[0]!)
    fireEvent.click(screen.getByTestId('sell-many'))
    expect(screen.getByTestId('sell-job-warning').textContent).toBe('Kept for a job change or supplies: Barren Trunk (13). They will be sold too.')
    // A warning, not a block.
    fireEvent.click(screen.getByRole('button', { name: /^Sell for / }))
    expect(state().account.storage.stacks[BARREN_TRUNK]).toBeUndefined()
  })

  it('a met goal still warns: Barren Trunk at 13/13 for Archer', () => {
    runtime.store!.getState().dispatch({ kind: 'debugGiveItem', itemId: BARREN_TRUNK, amount: 13 })
    aimAtArcher()
    render(<StorageScreen />)
    expect(screen.queryAllByText(/Archer needs/)).toHaveLength(0)
    fireEvent.click(screen.getByTestId('open-sell-many'))
    fireEvent.click(screen.getAllByText('Barren Trunk')[0]!)
    fireEvent.click(screen.getByTestId('sell-many'))
    expect(screen.getByTestId('sell-job-warning').textContent).toBe('Kept for a job change or supplies: Barren Trunk (13). They will be sold too.')
  })

  it('a restock item warns', () => {
    const BLUE_GEMSTONE = 717
    runtime.store!.getState().dispatch({ kind: 'debugGiveItem', itemId: BLUE_GEMSTONE, amount: 50 })
    runtime.store!.setState((now) => ({ state: { ...now.state, characters: { ...now.state.characters, c1: { ...now.state.characters.c1!, restock: [{ itemId: BLUE_GEMSTONE, amount: 30 }] } } } }))
    render(<StorageScreen />)
    fireEvent.click(screen.getByTestId('open-sell-many'))
    fireEvent.click(screen.getAllByText('Blue Gemstone')[0]!)
    fireEvent.click(screen.getByTestId('sell-many'))
    expect(screen.getByTestId('sell-job-warning').textContent).toBe('Kept for a job change or supplies: Blue Gemstone. They will be sold too.')
  })

  it('an item nothing keeps gives no warning', () => {
    runtime.store!.getState().dispatch({ kind: 'debugGiveItem', itemId: 1019, amount: 5 }) // Trunk: a Novice's next jobs ask none
    render(<StorageScreen />)
    fireEvent.click(screen.getByTestId('open-sell-many'))
    fireEvent.click(screen.getAllByText('Trunk')[0]!)
    fireEvent.click(screen.getByTestId('sell-many'))
    expect(screen.queryByTestId('sell-job-warning')).toBeNull()
  })

  it('hidden tab with sell many on and a row picked: a characters-only write (exp, hp) does not re-render (fix F5)', () => {
    vi.useFakeTimers()
    let commits = 0
    const screenAt = (focused: boolean) => <Profiler id="s" onRender={() => { commits++ }}><StorageScreen focused={focused} /></Profiler>
    const view = render(screenAt(true))
    fireEvent.click(screen.getByTestId('open-sell-many'))
    fireEvent.click(screen.getAllByText('Jellopy')[0]!)
    view.rerender(screenAt(false))
    act(() => void vi.advanceTimersByTime(5000))
    const before = commits
    const patch = (change: Record<string, unknown>) =>
      act(() => runtime.store!.setState((now) => ({ state: { ...now.state, characters: { ...now.state.characters, c1: { ...now.state.characters.c1!, ...change } } } })))
    patch({ exp: 5 })
    act(() => void vi.advanceTimersByTime(5000))
    patch({ exp: 9, hp: 1 })
    act(() => void runtime.store!.getState().dispatch({ kind: 'debugGiveItem', itemId: 909, amount: 5 }))
    act(() => void vi.advanceTimersByTime(5000))
    expect(commits).toBe(before)
  })

  it('a characters-only write does not re-render the bar on a shown tab either; its total follows the storage within the refresh', () => {
    vi.useFakeTimers()
    let commits = 0
    render(<Profiler id="s" onRender={() => { commits++ }}><StorageScreen /></Profiler>)
    fireEvent.click(screen.getByTestId('open-sell-many'))
    fireEvent.click(screen.getAllByText('Jellopy')[0]!)
    act(() => void vi.advanceTimersByTime(5000))
    const bar = screen.getByTestId('sell-many-summary')
    expect(bar.textContent).toMatch(/^150 items/)
    const before = commits
    act(() => runtime.store!.setState((now) => ({ state: { ...now.state, characters: { ...now.state.characters, c1: { ...now.state.characters.c1!, exp: 7 } } } })))
    expect(commits).toBe(before)
    act(() => void runtime.store!.getState().dispatch({ kind: 'debugGiveItem', itemId: 909, amount: 50 }))
    act(() => void vi.advanceTimersByTime(STORAGE_REFRESH_MS))
    expect(screen.getByTestId('sell-many-summary').textContent).toMatch(/^200 items/)
  })
})
