// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Command } from '@ro-idle/game-core'
import { createStore, type StoreApi } from 'zustand/vanilla'
import type { RatesStatus } from '../online/rates-sync.ts'
import type { GameStore } from '../store/game-store.ts'

const runtime = vi.hoisted(() => ({ store: null as StoreApi<GameStore> | null, commands: [] as Command[] }))
vi.mock('../store/use-game.ts', async () => {
  const { useStore } = await import('zustand')
  const useGame = <T,>(selector: (store: GameStore) => T): T => useStore(runtime.store!, selector)
  return {
    gameStore: { getState: () => runtime.store!.getState() }, useGame,
    useCharacter: (id: string) => useGame((store) => store.state.characters[id]),
    useParty: (id: string) => useGame((store) => store.state.parties[id]),
    useFeed: () => useGame((store) => store.feed),
    dispatch: (command: Command) => { runtime.commands.push(command); return runtime.store!.getState().dispatch(command) }
  }
})
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }))
vi.mock('../data/asset-index.ts', () => ({ assetIndex: {
  bodySheet: () => null, headSheet: () => null, bodyColors: () => [0], hairColors: () => [0], monsterSheet: () => null, itemIcon: () => null, skillIcon: () => null,
  uiPiece: (name: string) => ({ source: { uri: `https://assets.invalid/${name}.png` }, width: 4, height: 4 }), background: () => null, mapDisplayName: (map: string) => map
} }))
vi.mock('./preferences.ts', () => ({ useVisualPreferences: () => ({ reduceAnimations: true, damageNumbers: true }) }))
vi.mock('../render/SpriteCanvas.tsx', () => ({ SpriteCanvas: () => null, spriteNowMs: () => 0 }))
// The Character screen's switcher sheet holds the roster, which links to character creation.
vi.mock('expo-router', () => ({ useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {}, canGoBack: () => false }) }))
vi.mock('./art.tsx', async () => ({ ...(await vi.importActual('./art.tsx')), useBoxSize: () => ({ size: { width: 200, height: 20 }, onLayout: () => {} }) }))

import { getGameData } from '../data/game-data.ts'
import { createGameStore } from '../store/game-store.ts'
import { Button } from './Button.tsx'
import { Gauge } from './Gauge.tsx'
import { ItemIcon } from './ItemIcon.tsx'
import { SpriteView } from '../render/SpriteView.tsx'
import { CharacterScreen } from '../screens/character/CharacterScreen.tsx'
import { NoticeProvider } from '../screens/character/notice.tsx'
import { RulesTab } from '../screens/character/RulesTab.tsx'
import { RestockWindow } from '../screens/character/StockWindows.tsx'
import { StorageScreen } from '../screens/storage/StorageScreen.tsx'
import { ItemPopup } from '../screens/storage/ItemPopup.tsx'
import { allRows } from '../screens/storage/storage-rows.ts'
import { RatesSection } from '../screens/more/RatesSection.tsx'

const data = getGameData()
beforeEach(() => {
  runtime.store = createGameStore(data, 7)
  runtime.commands.length = 0
  runtime.store.getState().dispatch({ kind: 'createCharacter', name: 'Rendered', gender: 'Male', hair: { style: 1, color: 0 } })
})
afterEach(cleanup)

describe('rendered UI kit', () => {
  it('calls a button once and prevents a disabled press', () => {
    let calls = 0
    const view = render(<Button label="Press" onPress={() => calls++} />)
    fireEvent.click(screen.getByRole('button', { name: 'Press' }))
    expect(calls).toBe(1)
    view.rerender(<Button label="Press" disabled onPress={() => calls++} />)
    fireEvent.click(screen.getByRole('button', { name: 'Press' }))
    expect(calls).toBe(1)
  })
  it('renders a 25% gauge as 50 pixels on a 200-pixel track', () => {
    const view = render(<Gauge value={25} max={100} kind="hp" />)
    const cap = view.container.querySelector('img[src*="gauge_hp_right"]')!
    expect(cap).not.toBeNull()
    // right cap starts at 42 and is 8 pixels wide: fill ends at 50.
    expect((cap.parentElement as HTMLElement).style.left).toBe('42px')
    expect((cap.parentElement as HTMLElement).style.width).toBe('8px')
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('25')
  })
  it('shows names for missing item and sprite art', () => {
    render(<><ItemIcon itemId={999999} name="Missing item" /><SpriteView sheet={null} label="Missing sprite" group="idle" facing={0} startedAtMs={0} width={80} height={80} /></>)
    expect(screen.getByText('Missing item')).toBeTruthy()
    expect(screen.getByText('Missing sprite')).toBeTruthy()
  })
})

describe('rendered screens dispatch to the real store', () => {
  it('uses Look B in Status, Equipment and Skills, and removes worn gear with one command', () => {
    const view = render(<CharacterScreen />)
    for (const tab of ['Status', 'Equipment', 'Skills']) {
      fireEvent.click(screen.getByRole('tab', { name: new RegExp('^' + tab) }))
      expect(view.container.querySelector('img[src*="sysbox_"]')).toBeNull()
      if (tab === 'Equipment') {
        fireEvent.click(screen.getByTestId('remove-piece'))
        expect(runtime.commands).toEqual([{ kind: 'unequip', characterId: 'c1', slot: 'rightHand' }])
        expect(runtime.store!.getState().state.characters.c1!.equipment.rightHand).toBeUndefined()
      }
    }
  })
  it('renders excluded Ice Wall without a learn button as Mage skills become available', () => {
    const before = runtime.store!.getState().state
    runtime.store!.getState().replaceState({ ...before, characters: { c1: { ...before.characters.c1!, job: 'Wizard', skills: { 1: 9, 142: 1 }, skillPoints: 20 } } })
    render(<CharacterScreen />)
    fireEvent.click(screen.getByRole('tab', { name: /^Skills/ }))
    const skill = data.skillByName('WZ_ICEWALL')!
    expect(screen.getAllByText(skill.name).length).toBeGreaterThan(0)
    expect(screen.queryByTestId(`learn-${skill.id}`)).toBeNull()
    expect(screen.getAllByText('Not in this version').length).toBeGreaterThan(0)
  })
  it('offers Spend only with points, and sends exactly one raise drafted in the Spend sheet', () => {
    const before = runtime.store!.getState().state
    runtime.store!.getState().replaceState({ ...before, characters: { c1: { ...before.characters.c1!, statPoints: 0 } } })
    render(<CharacterScreen />)
    expect(screen.queryByTestId('attention-spend')).toBeNull()
    act(() => runtime.store!.getState().replaceState(before))
    fireEvent.click(screen.getByTestId('attention-spend'))
    fireEvent.click(screen.getByTestId('raise-str'))
    expect(runtime.commands).toEqual([])
    fireEvent.click(screen.getByTestId('spend-apply'))
    expect(runtime.commands).toEqual([{ kind: 'raiseStat', characterId: 'c1', stat: 'str' }])
    expect(runtime.store!.getState().state.characters.c1!.stats.str).toBe(2)
  })
  it('sends one raiseStat per affordable point at x10 from the Spend sheet', () => {
    render(<CharacterScreen />)
    fireEvent.click(screen.getByTestId('attention-spend'))
    fireEvent.click(screen.getByTestId('per-press-10'))
    fireEvent.click(screen.getByTestId('raise-str'))
    fireEvent.click(screen.getByTestId('spend-apply'))
    expect(runtime.commands).toHaveLength(10)
    expect(runtime.commands.every((command) => command.kind === 'raiseStat')).toBe(true)
    expect(runtime.store!.getState().state.characters.c1!.stats.str).toBe(11)
  })
  it('draws the Equip and Status windows: worn pieces by name, Pre-Renewal Atk split; a place opens the Equipment tab on it', () => {
    render(<CharacterScreen />)
    expect(screen.getByRole('button', { name: 'Right hand: Knife' })).toBeTruthy()
    expect(screen.getByText('Knife')).toBeTruthy()
    // Knife 17 + status attack 1 (STR 1) on the left; no refine on the right (pc.hpp:1255-1256).
    expect(screen.getByText('18 + 0')).toBeTruthy()
    expect(screen.getAllByText('48').length).toBeTruthy()
    fireEvent.click(screen.getByTestId('ro-slot-armor'))
    expect(screen.getByText('Body armour: choose')).toBeTruthy()
  })
  it('adds, switches off and deletes rules with one setSkillRules per edit', () => {
    const tab = () => render(<NoticeProvider><RulesTab character={runtime.store!.getState().state.characters.c1!} /></NoticeProvider>)
    tab()
    fireEvent.click(screen.getByTestId('new-rule'))
    fireEvent.click(screen.getByRole('button', { name: 'Attack' }))
    fireEvent.click(screen.getByTestId('submit-rule'))
    expect(runtime.commands).toHaveLength(1)
    expect(runtime.commands[0]?.kind).toBe('setSkillRules')
    expect(runtime.store!.getState().state.characters.c1!.skillRules).toHaveLength(4)
    cleanup()
    tab()
    fireEvent.click(screen.getByLabelText('Rule 4 on'))
    expect(runtime.commands).toHaveLength(2)
    expect(runtime.store!.getState().state.characters.c1!.skillRules[3]?.enabled).toBe(false)
    cleanup()
    tab()
    fireEvent.click(screen.getByLabelText('Edit rule 3'))
    fireEvent.click(screen.getByTestId('delete-rule'))
    expect(runtime.commands).toHaveLength(3)
    expect(runtime.commands.every((command) => command.kind === 'setSkillRules')).toBe(true)
    expect(runtime.store!.getState().state.characters.c1!.skillRules).toHaveLength(3)
  })
  it('restock Add item sends one setRestock', () => {
    render(<NoticeProvider><RestockWindow character={runtime.store!.getState().state.characters.c1!} /></NoticeProvider>)
    fireEvent.click(screen.getByTestId('add-restock'))
    const potion = screen.getAllByRole('button').find((button) => button.textContent?.includes('Red Potion') && !button.textContent.includes('Condensed'))!
    fireEvent.click(potion)
    expect(runtime.commands).toEqual([{ kind: 'setRestock', characterId: 'c1', rules: [{ itemId: 501, amount: 10 }] }])
    expect(runtime.store!.getState().state.characters.c1!.restock).toEqual([{ itemId: 501, amount: 10 }])
  })
  it('sells ten Jellopy with one command and changes the real storage', () => {
    const before = runtime.store!.getState().state
    runtime.store!.getState().replaceState({ ...before, account: { ...before.account, storage: { ...before.account.storage, stacks: { 909: 20 } } } })
    const row = allRows(runtime.store!.getState().state, data).find((row) => row.itemId === 909)!
    render(<ItemPopup itemId={909} row={row} onClose={() => {}} />)
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '10' } })
    fireEvent.click(screen.getByRole('button', { name: 'Sell N' }))
    expect(runtime.commands).toEqual([{ kind: 'sell', itemId: 909, amount: 10 }])
    expect(runtime.store!.getState().state.account.storage.stacks[909]).toBe(10)
  })
  it('mounts fewer than 40 rows from 50,000 stored pieces', () => {
    const before = runtime.store!.getState().state
    const pieces = Object.fromEntries(Array.from({ length: 50_000 }, (_, n) => [`p${n}`, { id: `p${n}`, itemId: 1201, refine: 0, cards: [] }]))
    runtime.store!.getState().replaceState({ ...before, account: { ...before.account, storage: { stacks: {}, pieces } } })
    render(<StorageScreen />)
    fireEvent.click(screen.getByRole('button', { name: 'Equipment' }))
    const rows = screen.getAllByRole('button').filter((button) => button.textContent?.includes('Knife'))
    expect(rows.length).toBeGreaterThan(0)
    expect(rows.length).toBeLessThan(40)
  })
  it('shows the rates read-only: no buttons, no field, no command', () => {
    runtime.store!.getState().dispatch({ kind: 'setRates', expRate: 250, dropRate: 100, from: '2026-12-01T09:05:00Z' })
    runtime.commands.length = 0
    const status = createStore<RatesStatus>()(() => ({ readAtMs: Date.now(), problem: null }))
    render(<RatesSection status={status} />)
    expect(screen.getByTestId('rate-Exp').textContent).toContain('×2.5')
    expect(screen.getByTestId('rate-Drops').textContent).toContain('×1')
    expect(screen.getByTestId('rates-note').textContent).toContain('Set by the game owner')
    expect(screen.queryAllByRole('button')).toHaveLength(0)
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.queryByText(/Raising it makes the idle game faster/)).toBeNull()
    expect(runtime.commands).toEqual([])
  })
})
