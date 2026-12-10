// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildPlanPreset, type Character, type Command } from '@ro-idle/game-core'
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
    useWatchedParty: () => useGame((store) => (store.watchPartyId === null ? undefined : store.state.parties[store.watchPartyId])),
    dispatch: (command: Command) => {
      runtime.commands.push(command)
      return runtime.store!.getState().dispatch(command)
    }
  }
})
vi.mock('expo-router', () => ({
  useRouter: () => ({ push: (route: string) => runtime.routes.push(route), replace: (route: string) => runtime.routes.push(route), back: () => {}, canGoBack: () => false })
}))
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }))
vi.mock('../../ui/preferences.ts', () => ({ useVisualPreferences: () => ({ reduceAnimations: true, damageNumbers: true }) }))
vi.mock('../../data/asset-index.ts', () => ({
  assetIndex: {
    bodySheet: () => null,
    headSheet: () => null,
    monsterSheet: () => null,
    itemIcon: () => null,
    skillIcon: () => null,
    uiPiece: (name: string) => ({ source: { uri: `https://assets.invalid/${name}.png` }, width: 4, height: 4 }),
    background: () => null,
    hairColors: () => [0],
    bodyColors: () => [0],
    skillDescription: () => null,
    mapDisplayName: (map: string) => map
  }
}))
vi.mock('../../render/SpriteCanvas.tsx', () => ({ SpriteCanvas: () => null, spriteNowMs: () => 0 }))
vi.mock('../../ui/art.tsx', async () => ({
  ...(await vi.importActual('../../ui/art.tsx')),
  useBoxSize: () => ({ size: { width: 200, height: 20 }, onLayout: () => {} })
}))
// The sub-tab bodies are not what these tests are about; Status is kept (it holds the attention card).
vi.mock('./EquipmentTab.tsx', () => ({ EquipmentTab: () => null }))
vi.mock('./SkillsTab.tsx', () => ({ SkillsTab: () => null }))
vi.mock('./RulesTab.tsx', () => ({ RulesTab: () => null }))
vi.mock('./CompanionsTab.tsx', () => ({ CompanionsTab: () => null }))

import { getGameData } from '../../data/game-data.ts'
import { createGameStore } from '../../store/game-store.ts'
import { dispatchRosterFixture } from '../../store/roster-fixture.ts'
import { CharacterScreen } from './CharacterScreen.tsx'

const data = getGameData()
const make = (name: string): Command => ({ kind: 'createCharacter', name, gender: 'Male', hair: { style: 1, color: 0 } })
const state = () => runtime.store!.getState().state
const click = (testId: string) => fireEvent.click(screen.getByTestId(testId))

/** Thirty characters (`c1` … `c30`, "Hero1" … "Hero30"), all slots open. */
function thirty(): void {
  const before = state()
  const first = before.characters.c1!
  const characters: Record<string, Character> = {}
  for (let n = 1; n <= 30; n++) characters[`c${n}`] = { ...first, id: `c${n}`, name: `Hero${n}`, partyId: n === 1 ? first.partyId : null }
  runtime.store!.getState().replaceState({ ...before, characters, account: { ...before.account, slots: 30 } })
}

beforeEach(() => {
  runtime.store = createGameStore(data, 7)
  runtime.commands.length = 0
  runtime.routes.length = 0
  dispatchRosterFixture(runtime.store, make('Ann'))
})
afterEach(cleanup)

describe('Character switcher (Task 4.1)', () => {
  it('with 30 characters the header stays one 56 dp row: no chip per character', () => {
    thirty()
    render(<CharacterScreen />)
    const row = screen.getByTestId('character-switcher')
    expect(getComputedStyle(row).height).toBe('56px')
    expect(row.textContent).toContain('Hero1')
    // The others are only in the sheet.
    expect(screen.queryByText('Hero30')).toBeNull()
    expect(screen.queryByTestId('roster-c30')).toBeNull()
  })

  it('shows name, job, levels and the unspent points as a badge', () => {
    const before = state()
    const c1 = before.characters.c1!
    act(() => runtime.store!.getState().replaceState({ ...before, characters: { ...before.characters, c1: { ...c1, baseLevel: 12, jobLevel: 7, statPoints: 5, skillPoints: 2 } } }))
    render(<CharacterScreen />)
    const row = screen.getByTestId('character-switcher')
    expect(row.textContent).toContain('Ann')
    expect(row.textContent).toContain('Novice')
    expect(row.textContent).toContain('Lv 12 / 7')
    expect(screen.getByTestId('switcher-points').textContent).toBe('7')
    expect(screen.getByRole('button', { name: 'Switch' })).toBeTruthy()
  })

  it('picking a character in the sheet shows it and closes the sheet', () => {
    thirty()
    render(<CharacterScreen />)
    fireEvent.click(screen.getByRole('button', { name: 'Switch' }))
    expect(screen.getByTestId('switch-sheet-panel')).toBeTruthy()
    click('roster-c17')
    expect(screen.queryByTestId('switch-sheet-panel')).toBeNull()
    expect(screen.getByTestId('character-switcher').textContent).toContain('Hero17')
    expect(runtime.commands).toEqual([])
  })

  it('the id param still selects the shown character', () => {
    thirty()
    render(<CharacterScreen characterId="c5" at="1" />)
    expect(screen.getByTestId('character-switcher').textContent).toContain('Hero5')
  })

  it('keeps "+ New" in the sheet with one short line; the full reason is in its label', () => {
    dispatchRosterFixture(runtime.store!, make('Bob'))
    render(<CharacterScreen />)
    fireEvent.click(screen.getByRole('button', { name: 'Switch' }))
    // The sheet repeats no "Roster · n / m slots" window title; the count is a small line.
    expect(screen.queryByText(/^Roster · /)).toBeNull()
    expect(screen.getByTestId('roster-count').textContent).toContain('2 / 12 slots used')
    const tiles = screen.getAllByTestId('roster-open')
    expect(tiles.length).toBeGreaterThan(0)
    expect(tiles[0]!.textContent).toBe('+ NewNeeds base Lv 30')
    expect(tiles[0]!.getAttribute('aria-label')).toBe('+ New. Reach base level 30 with a character first.')
    fireEvent.click(tiles[0]!)
    expect(runtime.routes).toEqual([])
    // Once creation is open, "+ New" leaves for the creation screen and closes the sheet.
    const grown = state()
    act(() => runtime.store!.getState().replaceState({ ...grown, characters: { ...grown.characters, c1: { ...grown.characters.c1!, baseLevel: 30 } } }))
    fireEvent.click(screen.getAllByTestId('roster-open')[0]!)
    // It says where it came from, so the new character opens on the Character tab afterwards.
    expect(runtime.routes).toEqual(['/create?from=character'])
    expect(screen.queryByTestId('switch-sheet-panel')).toBeNull()
  })

  it('with 0 points and a plan set (no attention card) the plan stays editable from the roster in the sheet', () => {
    const before = state()
    const c1 = before.characters.c1!
    act(() =>
      runtime.store!.getState().replaceState({
        ...before,
        characters: { ...before.characters, c1: { ...c1, statPoints: 0, skillPoints: 0, buildPlan: buildPlanPreset('mage')! } }
      })
    )
    render(<CharacterScreen />)
    expect(screen.queryByTestId('attention-card')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Switch' }))
    click('roster-manage-c1')
    click('open-plan')
    fireEvent.click(screen.getByRole('tab', { name: 'Presets' }))
    click('plan-preset-archer')
    expect(runtime.commands.at(-1)).toEqual({ kind: 'setBuildPlan', characterId: 'c1', plan: buildPlanPreset('archer') })
  })
})
