// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildPlanPreset } from '@ro-idle/game-core'
import type { StoreApi } from 'zustand/vanilla'
import type { GameStore } from '../../store/game-store.ts'

const runtime = vi.hoisted(() => ({ store: null as StoreApi<GameStore> | null, routes: [] as string[], surfaces: [] as string[] }))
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
  useRouter: () => ({ replace: (route: string) => runtime.routes.push(route), back: () => {}, canGoBack: () => false })
}))
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }))
vi.mock('../../data/asset-index.ts', () => ({
  assetIndex: {
    bodySheet: () => null, headSheet: () => null, monsterSheet: () => null, itemIcon: () => null, skillIcon: () => null,
    uiPiece: (name: string) => ({ source: { uri: `https://assets.invalid/${name}.png` }, width: 4, height: 4 }), background: () => null, mapDisplayName: (map: string) => map
  }
}))
vi.mock('../../render/SpriteCanvas.tsx', () => ({ SpriteCanvas: () => null, spriteNowMs: () => 0 }))
vi.mock('../../ui/art.tsx', async () => ({
  ...(await vi.importActual('../../ui/art.tsx')),
  useBoxSize: () => ({ size: { width: 200, height: 20 }, onLayout: () => {} })
}))

import { getGameData } from '../../data/game-data.ts'
import { createGameStore } from '../../store/game-store.ts'
import { CreateCharacter } from './CreateCharacter.tsx'

const data = getGameData()
beforeEach(() => {
  runtime.store = createGameStore(data, 7)
  runtime.routes.length = 0
})
afterEach(cleanup)

describe('character creation: look', () => {
  it('draws in Look B (the lists look): Look A is for the Fight screen only (review M7)', () => {
    runtime.surfaces.length = 0
    render(<CreateCharacter />)
    expect(runtime.surfaces).toContain('lists')
    expect(runtime.surfaces).not.toContain('fight')
  })
})

describe('character creation: build plan preset picker (owner decision 2026-11-24)', () => {
  it('lists the six presets; Create stays off until one is picked; the character starts with that plan', () => {
    render(<CreateCharacter />)
    for (const id of ['swordman', 'mage', 'archer', 'acolyte', 'merchant', 'thief']) expect(screen.getByTestId(`preset-${id}`)).toBeTruthy()
    fireEvent.change(screen.getByTestId('name'), { target: { value: 'Picker' } })
    const create = screen.getByTestId('create')
    fireEvent.click(create)
    expect(Object.keys(runtime.store!.getState().state.characters)).toHaveLength(0)
    expect(screen.getByText('Pick a build plan.')).toBeTruthy()

    fireEvent.click(screen.getByTestId('preset-mage'))
    expect(screen.getByTestId('preset-mage').getAttribute('aria-selected')).toBe('true')
    expect(screen.getByTestId('preset-thief').getAttribute('aria-selected')).toBe('false')
    fireEvent.click(screen.getByTestId('create'))
    const made = runtime.store!.getState().state.characters.c1
    expect(made?.name).toBe('Picker')
    expect(made?.buildPlan).toEqual(buildPlanPreset('mage'))
    expect(runtime.routes).toEqual(['/fight'])
  })
})
