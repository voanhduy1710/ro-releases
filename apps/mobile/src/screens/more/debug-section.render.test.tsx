// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Command } from '@ro-idle/game-core'
import type { StoreApi } from 'zustand/vanilla'
import type { GameStore } from '../../store/game-store.ts'

const runtime = vi.hoisted(() => ({ store: null as StoreApi<GameStore> | null, commands: [] as Command[], routes: [] as string[], dev: true }))
vi.mock('../../platform/build-kind.ts', () => ({ isDevBuild: () => runtime.dev }))
vi.mock('../../store/use-game.ts', async () => {
  const { useStore } = await import('zustand')
  return {
    gameStore: { getState: () => runtime.store!.getState() },
    useGame: <T,>(selector: (store: GameStore) => T): T => useStore(runtime.store!, selector),
    dispatch: (command: Command) => {
      runtime.commands.push(command)
      return runtime.store!.getState().dispatch(command)
    }
  }
})
vi.mock('expo-router', () => ({ useRouter: () => ({ push: (route: string) => runtime.routes.push(route) }) }))
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }))
vi.mock('../../data/asset-index.ts', () => ({
  assetIndex: {
    bodySheet: () => null, headSheet: () => null, monsterSheet: () => null, itemIcon: () => null, skillIcon: () => null,
    uiPiece: (name: string) => ({ source: { uri: `https://assets.invalid/${name}.png` }, width: 4, height: 4 }), background: () => null, mapDisplayName: (map: string) => map
  }
}))
vi.mock('../../ui/art.tsx', async () => ({ ...(await vi.importActual('../../ui/art.tsx')), useBoxSize: () => ({ size: { width: 200, height: 20 }, onLayout: () => {} }) }))

import { getGameData } from '../../data/game-data.ts'
import { createGameStore } from '../../store/game-store.ts'
import { DebugSection } from './DebugSection.tsx'

afterEach(cleanup)
beforeEach(() => {
  runtime.store = createGameStore(getGameData(), 7)
  runtime.commands.length = 0
  runtime.routes.length = 0
})

describe('More: debug section', () => {
  it('dev build: shows the Debug commands switch and toggling it dispatches setDebug', () => {
    runtime.dev = true
    render(<DebugSection />)
    expect(screen.getByText(/give items/)).toBeTruthy()
    fireEvent.click(screen.getByRole('switch', { name: 'Debug commands' }))
    expect(runtime.commands).toEqual([{ kind: 'setDebug', on: true }])
  })

  it('release build: hides the whole section even when the saved debug setting is on', () => {
    runtime.dev = false
    runtime.store!.getState().dispatch({ kind: 'setDebug', on: true })
    expect(runtime.store!.getState().state.settings.debug).toBe(true)
    runtime.commands.length = 0
    render(<DebugSection />)
    expect(screen.queryByRole('switch')).toBeNull()
    expect(screen.queryByText(/give items/)).toBeNull()
    expect(screen.queryByText('Debug screens')).toBeNull()
    expect(screen.queryByText('Debug')).toBeNull()
    expect(runtime.routes).toEqual([])
    expect(runtime.commands).toEqual([])
  })
})
