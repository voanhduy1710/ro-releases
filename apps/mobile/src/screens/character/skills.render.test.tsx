// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Command } from '@ro-idle/game-core'
import type { StoreApi } from 'zustand/vanilla'
import type { GameStore } from '../../store/game-store.ts'

const runtime = vi.hoisted(() => ({ store: null as StoreApi<GameStore> | null, commands: [] as Command[], refuse: null as Command['kind'] | null }))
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
      if (runtime.refuse === command.kind) return { kind: 'invalidInput', field: 'test', message: 'Refused for the test.' }
      return runtime.store!.getState().dispatch(command)
    }
  }
})
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }))
vi.mock('../../ui/preferences.ts', () => ({ useVisualPreferences: () => ({ reduceAnimations: true, damageNumbers: true }) }))
vi.mock('../../data/asset-index.ts', () => ({
  assetIndex: {
    bodySheet: () => null, headSheet: () => null, bodyColors: () => [0, 1, 2], hairColors: () => [0, 1], monsterSheet: () => null, itemIcon: () => null, skillIcon: () => null,
    uiPiece: (name: string) => ({ source: { uri: `https://assets.invalid/${name}.png` }, width: 4, height: 4 }), background: () => null, mapDisplayName: (map: string) => map, skillDescription: (aegis: string) => (aegis === 'KN_PIERCE' ? ['Type: Passive', 'Effect: More damage with spears.', '[Lv 1]: ATK +4', '[Lv 2]: ATK +8', '[Lv 3]: ATK +12'] : [])
  }
}))
vi.mock('../../render/SpriteCanvas.tsx', () => ({ SpriteCanvas: () => null, spriteNowMs: () => 0 }))
// The switcher's roster sheet links to character creation.
vi.mock('expo-router', () => ({ useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {}, canGoBack: () => false }) }))
vi.mock('../../ui/art.tsx', async () => ({ ...(await vi.importActual('../../ui/art.tsx')), useBoxSize: () => ({ size: { width: 200, height: 20 }, onLayout: () => {} }) }))

import { getGameData } from '../../data/game-data.ts'
import { createGameStore } from '../../store/game-store.ts'
import { CharacterScreen } from './CharacterScreen.tsx'

const data = getGameData()
const store = () => runtime.store!.getState()
const give = (command: Command) => expect(store().dispatch(command)).toBeNull()
const id = (aegis: string) => data.skillTree('Knight')!.skills.find((entry) => data.skill(entry.skillId)?.aegisName === aegis)!.skillId
const BASH = id('SM_BASH')
const PIERCE = id('KN_PIERCE')
const MAGNUM = id('SM_MAGNUM')

beforeEach(() => {
  runtime.refuse = null
  runtime.store = createGameStore(data, 7)
  runtime.commands.length = 0
  give({ kind: 'createCharacter', name: 'Ally', gender: 'Male', hair: { style: 1, color: 0 } })
  give({ kind: 'setDebug', on: true })
  give({ kind: 'debugSetLevel', characterId: 'c1', baseLevel: 60, jobLevel: 40, job: 'Knight' })
  give({ kind: 'debugSetSkill', characterId: 'c1', skillId: BASH, level: 10 })
  const state = store().state
  runtime.store!.setState({ state: { ...state, characters: { ...state.characters, c1: { ...state.characters.c1!, skillPoints: 4 } } } })
})
afterEach(cleanup)

function openSkills() {
  render(<CharacterScreen />)
  fireEvent.click(screen.getByRole('tab', { name: /^Skills/ }))
}

describe('Character screen: skill tree', () => {
  it('shows the window, the points and a tab per tier, opening on the current job', () => {
    openSkills()
    expect(screen.getByText('Skill tree')).toBeTruthy()
    expect(screen.getByText('4 skill points')).toBeTruthy()
    for (const tab of ['Novice', 'Swordman', 'Knight']) expect(screen.getByRole('tab', { name: new RegExp('^' + tab) })).toBeTruthy()
    expect(screen.getByLabelText('Details: Pierce')).toBeTruthy()
  })

  it('switching tab shows that tier, and a prerequisite chip shows on a row', () => {
    openSkills()
    expect(screen.queryByLabelText('Details: Bash')).toBeNull()
    expect(screen.getByText('Spear Mastery 1')).toBeTruthy()
    fireEvent.click(screen.getByRole('tab', { name: 'Swordman' }))
    expect(screen.getByLabelText('Details: Bash')).toBeTruthy()
    expect(screen.queryByLabelText('Details: Pierce')).toBeNull()
  })

  it('+ sends learnSkill', () => {
    openSkills()
    fireEvent.click(screen.getByRole('tab', { name: 'Swordman' }))
    fireEvent.click(screen.getByTestId(`learn-${MAGNUM}`))
    expect(runtime.commands).toContainEqual({ kind: 'learnSkill', characterId: 'c1', skillId: MAGNUM })
    expect(store().state.characters.c1?.skills[MAGNUM]).toBe(1)
  })

  it('tapping a row opens the detail with Needs and Learn', () => {
    openSkills()
    fireEvent.click(screen.getByLabelText('Details: Pierce'))
    expect(screen.getByText('Needs')).toBeTruthy()
    expect(screen.getByText('Level 1 (next)')).toBeTruthy()
    // The client's description, with only the next level's line (nothing learned yet).
    expect(screen.getByText('Effect: More damage with spears.')).toBeTruthy()
    expect(screen.getByText('[Lv 1]: ATK +4')).toBeTruthy()
    expect(screen.queryByText('[Lv 2]: ATK +8')).toBeNull()
    const learn = screen.getByRole('button', { name: 'Learn level 1 (1 point)' })
    expect(learn).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByText('Needs')).toBeNull()
    expect(PIERCE).toBeGreaterThan(0)
  })

  it('a refused Learn shows its reason inside the popup, which stays open (Task 8.1)', () => {
    openSkills()
    fireEvent.click(screen.getByRole('tab', { name: 'Swordman' }))
    fireEvent.click(screen.getByLabelText('Details: Magnum Break'))
    runtime.refuse = 'learnSkill'
    fireEvent.click(screen.getByRole('button', { name: 'Learn level 1 (1 point)' }))
    expect(screen.getByText('Needs')).toBeTruthy()
    // One on the screen line, one inside the popup that covers it.
    expect(screen.getAllByText('Refused for the test.')).toHaveLength(2)
  })

  it('an old refusal is gone when another skill opens', () => {
    openSkills()
    fireEvent.click(screen.getByRole('tab', { name: 'Swordman' }))
    fireEvent.click(screen.getByLabelText('Details: Magnum Break'))
    runtime.refuse = 'learnSkill'
    fireEvent.click(screen.getByRole('button', { name: 'Learn level 1 (1 point)' }))
    expect(screen.getAllByText('Refused for the test.').length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    fireEvent.click(screen.getByLabelText('Details: Bash'))
    expect(screen.queryByText('Refused for the test.')).toBeNull()
  })

  it('Reset asks to confirm, then sends resetSkills', () => {
    openSkills()
    fireEvent.click(screen.getByTestId('reset-skills'))
    expect(runtime.commands.some((command) => command.kind === 'resetSkills')).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }))
    expect(runtime.commands).toContainEqual({ kind: 'resetSkills', characterId: 'c1' })
  })
})
