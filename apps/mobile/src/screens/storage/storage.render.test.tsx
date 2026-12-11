// @vitest-environment happy-dom
import { Profiler } from 'react'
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
import { toastStore } from '../../ui/toast-store.ts'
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

describe('Storage screen additions (stage 4 Task 8)', () => {
  it('search waits 200 ms after typing before the list changes', () => {
    vi.useFakeTimers()
    render(<StorageScreen />)
    fireEvent.click(screen.getByRole('button', { name: 'Misc' }))
    expect(screen.queryAllByText('Jellopy').length).toBeGreaterThan(0)
    fireEvent.change(screen.getByTestId('storage-search'), { target: { value: 'knife' } })
    expect(screen.queryAllByText('Jellopy').length).toBeGreaterThan(0)
    act(() => void vi.advanceTimersByTime(SEARCH_DELAY_MS))
    expect(screen.queryAllByText('Jellopy')).toHaveLength(0)
    fireEvent.click(screen.getByRole('button', { name: 'Equipment' }))
    expect(screen.getAllByText(/\+4 Knife/).length).toBeGreaterThan(0)
  })

  it('adds a rule for every plain item the filter shows (never the card), changes and removes one', () => {
    render(<StorageScreen />)
    fireEvent.click(screen.getByRole('button', { name: 'Misc' }))
    fireEvent.click(screen.getByRole('button', { name: 'Misc' }))
    fireEvent.click(screen.getByTestId('open-auto-sell'))
    fireEvent.change(screen.getByTestId('item-amount'), { target: { value: '100' } })
    fireEvent.click(screen.getByTestId('add-filter-rules'))
    expect(runtime.commands).toEqual([])
    expect(screen.getByText(/2 items from the Misc list: keep 100 of each/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Add 2' }))
    expect(toastStore.getState().current).toMatchObject({ text: 'Added 2 rules.', tone: 'good' })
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
    fireEvent.click(screen.getByRole('button', { name: 'Equipment' }))
    fireEvent.click(screen.getByRole('button', { name: 'Equipment' }))
    fireEvent.click(screen.getAllByText(/\+4 Knife/)[0]!)
    expect(screen.getByText('Refine: +4')).toBeTruthy()
    expect(screen.getByText('Worn by Ann')).toBeTruthy()
    expect(screen.getByText(/Cards: empty slot/)).toBeTruthy()
    fireEvent.click(screen.getByTestId('piece-refine'))
    expect(runtime.routes).toEqual([`/refine?piece=${pieceId}`])
    fireEvent.click(screen.getByRole('button', { name: 'Equipment' }))
    fireEvent.click(screen.getAllByText(/\+4 Knife/)[0]!)
    fireEvent.click(screen.getByTestId('piece-cards'))
    expect(runtime.routes.at(-1)).toBe(`/cards?piece=${pieceId}`)
  })

  it('asks before selling a refined piece: the refine is lost', () => {
    const pieceId = Object.values(state().account.storage.pieces).find((piece) => piece.refine === 4)!.id
    render(<StorageScreen />)
    fireEvent.click(screen.getByRole('button', { name: 'Misc' }))
    fireEvent.click(screen.getByRole('button', { name: 'Equipment' }))
    fireEvent.click(screen.getAllByText(/\+4 Knife/)[0]!)
    fireEvent.click(screen.getByTestId('piece-sell'))
    expect(runtime.commands).toEqual([])
    expect(screen.getByText(/has \+4 refine/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /^Sell for/ }))
    expect(runtime.commands).toEqual([{ kind: 'sell', pieceId }])
    expect(state().account.storage.pieces[pieceId]).toBeUndefined()
  })
})

describe('Storage list on phones: pages and throttled refresh', () => {
  it('3,000 identical plain pieces occupy one visual stack with no hidden duplicate pages', () => {
    const before = state()
    const pieces = Object.fromEntries(Array.from({ length: 3_000 }, (_, n) => [`p${n}`, { id: `p${n}`, itemId: 1201, refine: 0, cards: [] }]))
    runtime.store!.getState().replaceState({ ...before, account: { ...before.account, storage: { stacks: {}, pieces } } })
    render(<StorageScreen />)
    fireEvent.click(screen.getByRole('button', { name: 'Misc' }))
    fireEvent.click(screen.getByRole('button', { name: 'Equipment' }))
    const knives = () => screen.getAllByRole('button').filter((button) => button.textContent?.includes('Knife'))
    expect(knives().length).toBeGreaterThan(0)
    expect(knives().length).toBeLessThanOrEqual(STORAGE_PAGE_SIZE)
    expect(screen.getByTestId('storage-count').textContent).toBe('Showing 1 of 1')
    expect(screen.getByText('×3,000')).toBeTruthy()
    expect(screen.queryByTestId('storage-more')).toBeNull()
    expect(knives().length).toBeLessThanOrEqual(2 * STORAGE_PAGE_SIZE)
    // A new direction starts again at one page.
    fireEvent.click(screen.getByTestId('storage-direction'))
    expect(screen.getByTestId('storage-count').textContent).toBe('Showing 1 of 1')
  })

  it('has no Show more when everything fits on one page', () => {
    render(<StorageScreen />)
    fireEvent.click(screen.getByRole('button', { name: 'Misc' }))
    expect(screen.queryByTestId('storage-more')).toBeNull()
  })

  it('drops arriving while the tab is open reach the list at most once a second; a filter change is at once', () => {
    vi.useFakeTimers()
    render(<StorageScreen />)
    fireEvent.click(screen.getByRole('button', { name: 'Misc' }))
    expect(screen.getByText('×150')).toBeTruthy()
    const give = () => act(() => void runtime.store!.getState().dispatch({ kind: 'debugGiveItem', itemId: 909, amount: 1 }))
    give()
    expect(screen.getByText('×151')).toBeTruthy() // the first change after a quiet spell shows at once
    give()
    give()
    expect(screen.getByText('×151')).toBeTruthy()
    act(() => void vi.advanceTimersByTime(1_000))
    expect(screen.getByText('×153')).toBeTruthy()
    give()
    expect(screen.queryByText('×154')).toBeNull()
    fireEvent.click(screen.getByTestId('storage-direction'))
    expect(screen.getByText('×154')).toBeTruthy()
  })

  it('a hidden tab ignores drops; coming back shows the storage at once', () => {
    vi.useFakeTimers()
    const view = render(<StorageScreen focused={false} />)
    fireEvent.click(screen.getByRole('button', { name: 'Misc' }))
    act(() => void runtime.store!.getState().dispatch({ kind: 'debugGiveItem', itemId: 909, amount: 5 }))
    act(() => void vi.advanceTimersByTime(5_000))
    expect(screen.getByText('×150')).toBeTruthy()
    view.rerender(<StorageScreen focused />)
    expect(screen.getByText('×155')).toBeTruthy()
  })

  it('a filter change runs the query once; the refresh tick after it does not run it again', () => {
    vi.useFakeTimers()
    render(<StorageScreen />)
    fireEvent.click(screen.getByRole('button', { name: 'Misc' }))
    const give = () => act(() => void runtime.store!.getState().dispatch({ kind: 'debugGiveItem', itemId: 909, amount: 1 }))
    give()
    give() // waits for the refresh tick
    const before = runtime.queries
    fireEvent.click(screen.getByTestId('storage-direction'))
    expect(runtime.queries).toBe(before + 1)
    act(() => void vi.advanceTimersByTime(2_000))
    expect(runtime.queries).toBe(before + 1)
    expect(screen.getByText('×152')).toBeTruthy()
  })

  it('a piece put on while the tab is hidden runs no query; coming back shows it worn', () => {
    vi.useFakeTimers()
    const view = render(<StorageScreen focused={false} />)
    fireEvent.click(screen.getByRole('button', { name: 'Misc' }))
    fireEvent.click(screen.getByRole('button', { name: 'Equipment' }))
    const before = runtime.queries
    const knifeRow = () => screen.getAllByRole('button').find((button) => button.textContent?.includes('+4 Knife'))!.textContent ?? ''
    expect(knifeRow()).not.toContain('worn')
    const pieceId = Object.values(state().account.storage.pieces).find((piece) => piece.refine === 4)!.id
    act(() => void runtime.store!.getState().dispatch({ kind: 'equip', characterId: 'c1', pieceId }))
    act(() => void vi.advanceTimersByTime(5_000))
    expect(runtime.queries).toBe(before)
    expect(knifeRow()).not.toContain('worn')
    view.rerender(<StorageScreen focused />)
    expect(runtime.queries).toBe(before + 1)
    expect(knifeRow()).toContain('worn')
  })
})

describe('Storage navigation: one row, Recent first', () => {
  const feedOf = (...itemIds: number[]) => itemIds.map((itemId, at) => ({ seq: at + 1, atMs: at, event: { kind: 'drop' as const, atMs: at, partyId: 'p1', mobId: 1, itemId, amount: 1, pieceId: null } }))

  it('opens on All when nothing dropped lately and has the Recent chip first', () => {
    render(<StorageScreen />)
    const chips = ['Recent', 'All', 'Usable', 'Equipment', 'Ammo', 'Pets', 'Misc', 'Premium']
    for (const name of chips) expect(screen.getByRole('button', { name })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'All' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getAllByText('Jellopy').length).toBeGreaterThan(0)
    expect(screen.getAllByText(/Knife/).length).toBeGreaterThan(0)
  })

  it('opens on Recent when items dropped: only those, newest first', () => {
    act(() => runtime.store!.setState({ feed: feedOf(914, 909) }))
    render(<StorageScreen />)
    expect(screen.getByRole('button', { name: 'Recent' }).getAttribute('aria-pressed')).toBe('true')
    const names = screen.getAllByRole('button').map((button) => button.textContent ?? '').filter((text) => /^(Jellopy|Fluff|.*Knife|Poring Card)/.test(text))
    expect(names[0]).toContain('Jellopy')
    expect(names[1]).toContain('Fluff')
    expect(names).toHaveLength(2)
  })

  it('shows Items once, Refine, Cards and the carried switch as 44 dp buttons that still route', () => {
    const routes: string[] = []
    render(<StorageScreen onOpenRoute={(route) => routes.push(route)} />)
    expect(screen.getAllByText('Items')).toHaveLength(1)
    fireEvent.click(screen.getByTestId('storage-refine'))
    fireEvent.click(screen.getByTestId('storage-cards'))
    fireEvent.click(screen.getByTestId('open-inventory'))
    expect(routes).toEqual(['/refine', '/cards', '/items'])
    expect(screen.getByRole('tab', { name: 'Shop' })).toBeTruthy()
  })

  it('shows the Weapon/Armor row only under Equipment', () => {
    render(<StorageScreen />)
    expect(screen.queryByRole('button', { name: 'Weapon' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Equipment' }))
    expect(screen.getByRole('button', { name: 'Weapon' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Both' })).toBeTruthy()
  })

  it('an empty category says so with an EmptyState', () => {
    render(<StorageScreen />)
    fireEvent.click(screen.getByRole('button', { name: 'Pets' }))
    expect(screen.getByText('Nothing in Pets yet')).toBeTruthy()
  })
  it('opens on All when the only recent event is an autoSold item that is not in storage', () => {
    act(() => runtime.store!.setState({ feed: [{ seq: 1, atMs: 0, event: { kind: 'autoSold', atMs: 0, itemId: 501, amount: 3, zeny: 30 } }] }))
    render(<StorageScreen />)
    expect(screen.getByRole('button', { name: 'All' }).getAttribute('aria-pressed')).toBe('true')
  })

  it('disables Sort while Recent is on', () => {
    act(() => runtime.store!.setState({ feed: feedOf(909) }))
    render(<StorageScreen />)
    expect(screen.getByTestId('storage-sort').getAttribute('aria-disabled')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'All' }))
    expect(screen.getByTestId('storage-sort').getAttribute('aria-disabled')).not.toBe('true')
  })

  it('a hidden Storage tab does not re-render when the feed changes', () => {
    let commits = 0
    render(<Profiler id="s" onRender={() => { commits++ }}><StorageScreen focused={false} /></Profiler>)
    const before = commits
    act(() => runtime.store!.setState({ feed: feedOf(909) }))
    act(() => runtime.store!.setState({ feed: feedOf(909, 914) }))
    expect(commits).toBe(before)
  })
})

describe('Job hand-in items (Task 5.2)', () => {
  it('marks the item a character job goal still needs, and only that row', () => {
    const store = runtime.store!
    store.getState().dispatch({ kind: 'debugGiveItem', itemId: 1068, amount: 6 }) // Barren Trunk
    store.setState((now) => ({ state: { ...now.state, characters: { ...now.state.characters, c1: { ...now.state.characters.c1!, jobGoal: 'Archer' } } } }))
    render(<StorageScreen />)
    expect(screen.getAllByText(/Archer needs 7/)).toHaveLength(1)
  })
  it('shows no mark without a job goal', () => {
    render(<StorageScreen />)
    expect(screen.queryAllByText(/needs/)).toHaveLength(0)
  })
  it('a characters-only change (exp, hp) does not redo the rows, a job goal change does', () => {
    vi.useFakeTimers()
    const store = runtime.store!
    store.getState().dispatch({ kind: 'debugGiveItem', itemId: 1068, amount: 6 })
    const patch = (change: Record<string, unknown>) =>
      act(() => store.setState((now) => ({ state: { ...now.state, characters: { ...now.state.characters, c1: { ...now.state.characters.c1!, ...change } } } })))
    let commits = 0
    render(<Profiler id="s" onRender={() => { commits++ }}><StorageScreen /></Profiler>)
    expect(screen.queryAllByText(/Archer needs/)).toHaveLength(0)
    const before = commits
    patch({ exp: 5 })
    act(() => void vi.advanceTimersByTime(5000))
    patch({ exp: 9, hp: 1 })
    act(() => void vi.advanceTimersByTime(5000))
    expect(commits).toBe(before)
    patch({ jobGoal: 'Archer' })
    act(() => void vi.advanceTimersByTime(5000))
    expect(screen.getAllByText(/Archer needs 7/)).toHaveLength(1)
  })

})
