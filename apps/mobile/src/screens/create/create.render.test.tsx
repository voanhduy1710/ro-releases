// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { StoreApi } from 'zustand/vanilla'
import type { GameStore } from '../../store/game-store.ts'

const runtime = vi.hoisted(() => ({ store: null as StoreApi<GameStore> | null, routes: [] as string[], tabs: [] as string[], surfaces: [] as string[] }))
vi.mock('../../ui/look.tsx', async () => {
  const actual = await vi.importActual<typeof import('../../ui/look.tsx')>('../../ui/look.tsx')
  return {
    ...actual,
    LookScope: (props: Parameters<typeof actual.LookScope>[0]) => {
      runtime.surfaces.push(props.surface)
      return actual.LookScope(props)
    }
  }
})
vi.mock('../../store/use-game.ts', async () => {
  const { useStore } = await import('zustand')
  return {
    gameStore: { getState: () => runtime.store!.getState() },
    useGame: <T,>(selector: (store: GameStore) => T): T => useStore(runtime.store!, selector)
  }
})
vi.mock('expo-router', () => ({
  useRouter: () => ({ replace: (route: string) => runtime.routes.push(route), push: (route: string) => runtime.routes.push(route), back: () => {}, canGoBack: () => false })
}))
vi.mock('../../ui/open-tab.ts', () => ({ useOpenTab: () => (route: string) => runtime.tabs.push(route) }))
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }))
vi.mock('../../data/asset-index.ts', () => ({
  assetIndex: {
    bodySheet: () => null, headSheet: () => null, hairColors: () => [0, 3, 5], bodyColors: () => [0], monsterSheet: () => null, itemIcon: () => null, skillIcon: () => null,
    uiPiece: (name: string) => ({ source: { uri: `https://assets.invalid/${name}.png` }, width: 4, height: 4 }), background: () => null, mapDisplayName: (map: string) => map
  }
}))
vi.mock('../../render/SpriteCanvas.tsx', () => ({ SpriteCanvas: () => null, spriteNowMs: () => 0 }))
// Keep the real stat buttons; only raster drawing is replaced in the DOM test.
vi.mock('@shopify/react-native-skia', () => ({
  Canvas: ({ children }: { children: import('react').ReactNode }) => <div>{children}</div>,
  Path: () => null,
  Skia: { PathBuilder: { Make: () => ({ moveTo() {}, lineTo() {}, close() {}, detach: () => ({}) }) } }
}))
vi.mock('../../ui/art.tsx', async () => ({
  ...(await vi.importActual('../../ui/art.tsx')),
  useBoxSize: () => ({ size: { width: 200, height: 20 }, onLayout: () => {} })
}))

import { getGameData } from '../../data/game-data.ts'
import { createGameStore } from '../../store/game-store.ts'
import { CreateCharacter } from './CreateCharacter.tsx'
import { NewCharacterButton } from './NewCharacterButton.tsx'

const data = getGameData()
beforeEach(() => {
  runtime.store = createGameStore(data, 7)
  runtime.routes.length = 0
  runtime.tabs.length = 0
})
afterEach(cleanup)

function spendStartingPoints() {
  for (const stat of ['str', 'agi', 'vit', 'int', 'dex', 'luk']) {
    for (let i = 0; i < 4; i++) fireEvent.click(screen.getByTestId(`stat-${stat}-plus`))
  }
}

describe('character creation: look', () => {
  it('draws in Look B (the lists look): Look A is for the Fight screen only (review M7)', () => {
    runtime.surfaces.length = 0
    render(<CreateCharacter />)
    expect(runtime.surfaces).toContain('lists')
    expect(runtime.surfaces).not.toContain('fight')
  })
})

describe('character creation: progression lock', () => {
  it('locks both entry and direct creation until an existing character reaches base level 30', () => {
    runtime.store!.getState().dispatch({ kind: 'createCharacter', name: 'Existing', gender: 'Male', hair: { style: 1, color: 0 } })
    render(<><NewCharacterButton /><CreateCharacter /></>)
    expect((screen.getByTestId('new-character') as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getAllByText('Reach base level 30 with a character first.')).toHaveLength(2)
    spendStartingPoints()
    fireEvent.change(screen.getByTestId('name'), { target: { value: 'Second' } })
    expect((screen.getByTestId('create') as HTMLButtonElement).disabled).toBe(true)
    act(() => {
      runtime.store!.getState().dispatch({ kind: 'setDebug', on: true })
      runtime.store!.getState().dispatch({ kind: 'debugSetLevel', characterId: 'c1', baseLevel: 30, jobLevel: 1 })
    })
    expect((screen.getByTestId('new-character') as HTMLButtonElement).disabled).toBe(false)
    expect((screen.getByTestId('create') as HTMLButtonElement).disabled).toBe(false)
    fireEvent.click(screen.getByTestId('create'))
    expect(runtime.store!.getState().state.characters.c2?.name).toBe('Second')
  })
})

describe('character creation: the Make Your Character window', () => {
  it('allocates starting stats by hand, with no build plan picker', () => {
    render(<CreateCharacter />)
    expect(screen.getByTestId('start-str').textContent).toBe('1')
    expect(screen.getByTestId('hexagon').getAttribute('aria-label')).toContain('INT 1')
    expect(screen.getByTestId('start-int').textContent).toBe('1')
    spendStartingPoints()
    fireEvent.click(screen.getByTestId('stat-int-minus'))
    expect(screen.getByTestId('start-int').textContent).toBe('4')
    expect(screen.getByText('Spend the remaining 2 starting points.')).toBeTruthy()
    fireEvent.click(screen.getByTestId('stat-int-plus'))
    const int = Number(screen.getByTestId('start-int').textContent)
    expect(int).toBe(5)
    expect(screen.getByTestId('hexagon').getAttribute('aria-label')).toContain(`INT ${int}`)
    // The preview is played on a copy: nothing was created.
    expect(Object.keys(runtime.store!.getState().state.characters)).toHaveLength(0)
    fireEvent.change(screen.getByTestId('name'), { target: { value: 'Mage' } })
    fireEvent.click(screen.getByTestId('create'))
    expect(runtime.store!.getState().state.characters.c1?.stats.int).toBe(int)
  })

  it('changes the hair style with the side arrows and the dye with the arrow above, and creates with both', () => {
    render(<CreateCharacter />)
    fireEvent.click(screen.getByTestId('style-next'))
    fireEvent.click(screen.getByTestId('style-next'))
    fireEvent.click(screen.getByTestId('style-previous'))
    fireEvent.click(screen.getByTestId('hair-color-next'))
    fireEvent.change(screen.getByTestId('name'), { target: { value: 'Dyed' } })
    spendStartingPoints()
    fireEvent.click(screen.getByTestId('create'))
    expect(runtime.store!.getState().state.characters.c1?.hair).toEqual({ style: 2, color: 3 })
  })
})

describe('character creation without a plan (owner 2026-12-01)', () => {
  it('raises by tapping each triangular label, refunds with minus and resets; touch areas are 44 dp', () => {
    render(<CreateCharacter />)
    for (const stat of ['str', 'agi', 'vit', 'int', 'dex', 'luk']) {
      const button = screen.getByTestId(`hex-${stat}`)
      expect(getComputedStyle(button).width).toBe('44px')
      expect(getComputedStyle(button).height).toBe('44px')
      fireEvent.click(button)
      expect(screen.getByTestId(`start-${stat}`).textContent).toBe('2')
      expect(screen.getByTestId('hexagon').getAttribute('aria-label')).toContain(`${stat.toUpperCase()} 2`)
    }
    fireEvent.click(screen.getByTestId('stat-str-minus'))
    expect(screen.getByTestId('start-str').textContent).toBe('1')
    fireEvent.click(screen.getByTestId('reset-starting-stats'))
    expect(screen.getByText('Spend the remaining 48 starting points.')).toBeTruthy()
    spendStartingPoints()
    for (const stat of ['str', 'agi', 'vit', 'int', 'dex', 'luk']) {
      expect((screen.getByTestId(`hex-${stat}`) as HTMLButtonElement).disabled).toBe(true)
    }
  })

  it('creates after hand allocation, with an empty plan and no picker', () => {
    render(<CreateCharacter />)
    expect(screen.queryByText('Build plan')).toBeNull()
    expect(screen.queryByTestId('preset-mage')).toBeNull()
    fireEvent.change(screen.getByTestId('name'), { target: { value: 'Manual' } })
    expect((screen.getByTestId('create') as HTMLButtonElement).disabled).toBe(true)
    spendStartingPoints()
    fireEvent.click(screen.getByTestId('create'))
    expect(runtime.store!.getState().state.characters.c1?.buildPlan).toEqual({ stats: [], skills: [] })
    expect(runtime.tabs).toEqual(['/fight'])
  })
})
