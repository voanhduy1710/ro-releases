// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Command, EquipmentPiece } from '@ro-idle/game-core'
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
vi.mock('../../data/asset-index.ts', () => ({
  assetIndex: {
    bodySheet: () => null, headSheet: () => null, monsterSheet: () => null, itemIcon: () => null, skillIcon: () => null,
    uiPiece: (name: string) => ({ source: { uri: `https://assets.invalid/${name}.png` }, width: 4, height: 4 }), background: () => null, mapDisplayName: (map: string) => map
  }
}))
vi.mock('../../ui/art.tsx', async () => ({ ...(await vi.importActual('../../ui/art.tsx')), useBoxSize: () => ({ size: { width: 200, height: 20 }, onLayout: () => {} }) }))

import { getGameData } from '../../data/game-data.ts'
import { createGameStore } from '../../store/game-store.ts'
import { CardScreen } from './CardScreen.tsx'
import { RefineScreen } from './RefineScreen.tsx'

const data = getGameData()
const KNIFE = 1201
const GUARD_1 = 2102 // Guard [1]
const ANUBIS_CARD = 4138
const PORING_CARD = 4001 // armour card: does not go into a Guard

const store = () => runtime.store!.getState()
const give = (command: Command) => expect(store().dispatch(command)).toBeNull()
/** The newest piece of `itemId` in the storage. */
function pieceOf(itemId: number, refine?: number): EquipmentPiece {
  const all = Object.values(store().state.account.storage.pieces).filter((piece) => piece.itemId === itemId && (refine === undefined || piece.refine === refine))
  return all[all.length - 1]!
}

beforeEach(() => {
  runtime.store = createGameStore(data, 7)
  runtime.commands.length = 0
  give({ kind: 'createCharacter', name: 'Smith', gender: 'Male', hair: { style: 1, color: 0 } })
  give({ kind: 'setDebug', on: true })
  give({ kind: 'debugGiveZeny', amount: 1_000_000 })
})
afterEach(cleanup)

describe('Refine screen', () => {
  it('warns that a failure destroys the piece and its cards, asks first, and sends one refine', () => {
    give({ kind: 'debugGiveItem', itemId: KNIFE, refine: 7 })
    const knife = pieceOf(KNIFE, 7)
    render(<RefineScreen pieceId={knife.id} />)
    expect(screen.getAllByText('+7 Knife [3]').length).toBeGreaterThan(0)
    expect(screen.getByText('Next try: +8')).toBeTruthy()
    expect(screen.getByTestId('destroy-warning').textContent).toMatch(/DESTROYS this piece/)
    expect(screen.queryByTestId('refine-safe')).toBeNull()

    fireEvent.click(screen.getByTestId('refine-once'))
    expect(runtime.commands).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: 'Refine anyway' }))
    expect(runtime.commands).toEqual([{ kind: 'refine', pieceId: knife.id, times: 1, stopAtSafeLimit: false }])
    const after = store().state.account.storage.pieces[knife.id]
    const result = screen.getByTestId('refine-result').textContent ?? ''
    if (after === undefined) expect(result).toMatch(/Failed: \+7 Knife was destroyed/)
    else expect(result).toMatch(/Success: Knife is now \+8/)
  })

  it('climbs to the safe limit without risk', () => {
    give({ kind: 'debugGiveItem', itemId: KNIFE })
    const knife = pieceOf(KNIFE, 0)
    render(<RefineScreen pieceId={knife.id} />)
    expect(screen.queryByTestId('destroy-warning')).toBeNull()
    fireEvent.click(screen.getByTestId('refine-safe'))
    expect(runtime.commands).toEqual([{ kind: 'refine', pieceId: knife.id, times: 7, stopAtSafeLimit: true }])
    expect(store().state.account.storage.pieces[knife.id]?.refine).toBe(7)
    expect(screen.getByText('Success: Knife is now +7.')).toBeTruthy()
  })

  it('opened without a piece lists pieces to pick; combines rough ore', () => {
    give({ kind: 'debugGiveItem', itemId: 756, amount: 12 }) // Rough Oridecon
    render(<RefineScreen pieceId={null} />)
    expect(screen.getByText('Pick a piece to refine')).toBeTruthy()
    fireEvent.click(screen.getByTestId('combine-984-all'))
    expect(runtime.commands).toEqual([{ kind: 'combineOre', oreItemId: 984, amount: 2 }])
    expect(store().state.account.storage.stacks[984]).toBe(2)
    fireEvent.click(screen.getByTestId('combine-984-1'))
    expect(screen.getByText(/One takes 5 Rough Oridecon/)).toBeTruthy()

    const first = Object.values(store().state.account.storage.pieces)[0]!
    fireEvent.click(screen.getByTestId(`pick-${first.id}`))
    expect(screen.getByText('Piece')).toBeTruthy()
  })
})

describe('Card screen', () => {
  it('lists only the cards that fit, asks first (permanent), and sends one slotCard', () => {
    give({ kind: 'debugGiveItem', itemId: GUARD_1 })
    give({ kind: 'debugGiveItem', itemId: ANUBIS_CARD, amount: 2 })
    give({ kind: 'debugGiveItem', itemId: PORING_CARD })
    const guard = pieceOf(GUARD_1)
    render(<CardScreen pieceId={guard.id} />)
    expect(screen.getByText('1 of 1')).toBeTruthy()
    expect(screen.getByTestId(`card-${ANUBIS_CARD}`)).toBeTruthy()
    expect(screen.queryByTestId(`card-${PORING_CARD}`)).toBeNull()

    fireEvent.click(screen.getByTestId(`card-${ANUBIS_CARD}`))
    expect(screen.getByText('This is permanent: a card cannot be taken out of a piece again.')).toBeTruthy()
    expect(runtime.commands).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: 'Slot for good' }))
    expect(runtime.commands).toEqual([{ kind: 'slotCard', pieceId: guard.id, cardItemId: ANUBIS_CARD }])
    expect(store().state.account.storage.pieces[guard.id]?.cards).toEqual([ANUBIS_CARD])
    expect(screen.getByText('Every slot is used.')).toBeTruthy()
    expect(screen.getByText(/is now in Guard \[1\]/)).toBeTruthy()
  })

  it('opened without a piece lists the pieces with slots', () => {
    give({ kind: 'debugGiveItem', itemId: GUARD_1 })
    render(<CardScreen pieceId={null} />)
    const guard = pieceOf(GUARD_1)
    fireEvent.click(screen.getByTestId(`pick-${guard.id}`))
    expect(screen.getByText('Cards that fit')).toBeTruthy()
  })
})
