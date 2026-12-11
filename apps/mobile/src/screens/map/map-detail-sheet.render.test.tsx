// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Command, Settings } from '@ro-idle/game-core'
import type { StoreApi } from 'zustand/vanilla'
import type { GameStore } from '../../store/game-store.ts'

const runtime = vi.hoisted(() => ({ store: null as StoreApi<GameStore> | null, commands: [] as Command[] }))
vi.mock('../../store/use-game.ts', async () => {
  const { useStore } = await import('zustand')
  const useGame = <T,>(selector: (store: GameStore) => T): T => useStore(runtime.store!, selector)
  return {
    gameStore: { getState: () => runtime.store!.getState() },
    useGame,
    dispatch: (command: Command) => {
      runtime.commands.push(command)
      return runtime.store!.getState().dispatch(command)
    }
  }
})
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }))
vi.mock('../../ui/preferences.ts', () => ({ useVisualPreferences: () => ({ reduceAnimations: true, damageNumbers: true }) }))
vi.mock('../../data/asset-index.ts', () => ({
  assetIndex: { uiPiece: () => null, itemIcon: () => null, monsterSheet: () => null, minimap: () => null, mapDisplayName: (map: string) => map }
}))
vi.mock('../../render/SpriteCanvas.tsx', () => ({ SpriteCanvas: () => null, spriteNowMs: () => 0 }))

import { getGameData } from '../../data/game-data.ts'
import { createGameStore } from '../../store/game-store.ts'
import { MapDetailSheet } from './MapDetailSheet.tsx'
import { mapRows, tripText, type MapRow } from './map-rows.ts'

const data = getGameData()
const state = () => runtime.store!.getState().state
const rates = (expRate: number, dropRate: number): Settings => ({ expRate, dropRate, debug: false })

function placeParty(location: string, extra: Record<string, unknown> = {}) {
  const before = state()
  runtime.store!.setState({ state: { ...before, parties: { ...before.parties, p1: { ...before.parties.p1!, location, targetMap: location, activity: { kind: 'idle' }, ...extra } } } })
}

function rowOf(map: string, from: string): MapRow {
  return mapRows(data, { from, level: 1, query: '', nameOf: (m) => (m === 'prt_fild08' ? 'Prontera Field 8' : m) }).find((row) => row.map === map)!
}

interface Extra {
  current?: boolean
  inRoam?: boolean
  onAddToRoam?: (map: string) => void
  onClose?: () => void
  settings?: Settings
}

function show(row: MapRow, extra: Extra = {}) {
  return render(
    <MapDetailSheet
      row={row}
      data={data}
      partyId="p1"
      current={extra.current ?? false}
      rates={extra.settings ?? rates(100, 100)}
      townName={(town) => town}
      inRoam={extra.inRoam ?? false}
      onAddToRoam={extra.onAddToRoam ?? (() => undefined)}
      onClose={extra.onClose ?? (() => undefined)}
    />
  )
}

beforeEach(() => {
  runtime.store = createGameStore(data, 7)
  runtime.commands.length = 0
  expect(runtime.store.getState().dispatch({ kind: 'createCharacter', name: 'Ann', gender: 'Female', hair: { style: 1, color: 0 } })).toBeNull()
  placeParty('prontera')
})
afterEach(cleanup)

describe('MapDetailSheet', () => {
  it('is a sheet headed by the place name, then the map code and the minimap', () => {
    show(rowOf('prt_fild08', 'prontera'))
    expect(screen.getByRole('dialog', { name: 'Prontera Field 8' })).toBeTruthy()
    expect(screen.getByText(/prt_fild08/)).toBeTruthy()
    expect(screen.getByTestId('map-detail-minimap')).toBeTruthy()
  })

  it("lists every drop of Poring with its chance, the card with a Card tag, and exp at the current rate", () => {
    show(rowOf('prt_fild08', 'prontera'), { settings: rates(300, 100) })
    const poring = data.mob(1002)!
    expect(screen.getAllByText('Jellopy').length).toBeGreaterThan(0)
    expect(screen.getAllByText('70%').length).toBeGreaterThan(0)
    expect(screen.getByText('Poring Card')).toBeTruthy()
    expect(screen.getAllByText('0.01%').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Card').length).toBeGreaterThan(0)
    expect(screen.getByText(`Base ${(poring.baseExp * 3).toLocaleString('en-US')} · Job ${(poring.jobExp * 3).toLocaleString('en-US')} (alone)`, { exact: false })).toBeTruthy()
    expect(screen.getByText(/Exp ×3 · Drop ×1/)).toBeTruthy()
    expect(screen.getAllByText('Passive').length).toBeGreaterThan(0)
  })

  it('has one primary Go here with the trip time, which sends the party, and Add to roam', () => {
    const added: string[] = []
    const row = rowOf('prt_fild08', 'prontera')
    show(row, { onAddToRoam: (map) => added.push(map) })
    fireEvent.click(screen.getByRole('button', { name: 'Add to roam' }))
    expect(added).toEqual(['prt_fild08'])
    act(() => fireEvent.click(screen.getByRole('button', { name: `Go here · ${tripText(row.travelMs ?? 0)}` })))
    expect(runtime.commands.some((c) => c.kind === 'setPartyMap' && c.map === 'prt_fild08')).toBe(true)
  })

  it('says In roam when the map is already in the roam list', () => {
    show(rowOf('prt_fild08', 'prontera'), { inRoam: true })
    expect(screen.getByRole('button', { name: 'In roam' })).toBeTruthy()
  })

  it('warns on the training ground before Go here', () => {
    placeParty('new_1-3')
    show(rowOf('prt_fild08', 'new_1-3'))
    expect(screen.getByText(/You cannot come back to the training ground\./)).toBeTruthy()
  })

  it('warns that going loses the running fight', () => {
    placeParty('prontera', { location: 'prt_fild08', targetMap: 'prt_fild08', encounter: { monsters: [] } })
    show(rowOf('prt_fild07', 'prt_fild08'))
    expect(screen.getByText(/loses the running fight/)).toBeTruthy()
  })
})
