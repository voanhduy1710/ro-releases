// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Character, Command, EquipmentPiece } from '@ro-idle/game-core'
import type { StoreApi } from 'zustand/vanilla'
import type { GameStore } from '../../store/game-store.ts'

const runtime = vi.hoisted(() => ({ store: null as StoreApi<GameStore> | null }))
vi.mock('../../store/use-game.ts', async () => {
  const { useStore } = await import('zustand')
  const useGame = <T,>(selector: (store: GameStore) => T): T => useStore(runtime.store!, selector)
  return {
    gameStore: { getState: () => runtime.store!.getState() },
    useGame,
    useCharacter: (id: string) => useGame((store) => store.state.characters[id]),
    dispatch: (command: Command) => runtime.store!.getState().dispatch(command)
  }
})
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }))
vi.mock('../../data/asset-index.ts', () => ({
  assetIndex: {
    bodySheet: () => null, headSheet: () => null, monsterSheet: () => null, itemIcon: () => null, skillIcon: () => null,
    uiPiece: (name: string) => ({ source: { uri: `https://assets.invalid/${name}.png` }, width: 4, height: 4 }), background: () => null, mapDisplayName: (map: string) => map
  }
}))
vi.mock('../../render/SpriteCanvas.tsx', () => ({ SpriteCanvas: () => null, spriteNowMs: () => 0 }))
vi.mock('../../ui/art.tsx', async () => ({ ...(await vi.importActual('../../ui/art.tsx')), useBoxSize: () => ({ size: { width: 200, height: 20 }, onLayout: () => {} }) }))
vi.mock('../character/LoadoutsPanel.tsx', () => ({ LoadoutsPanel: () => null }))
vi.mock('../character/PaperDoll.tsx', () => ({ PaperDoll: () => null }))

import { getGameData } from '../../data/game-data.ts'
import { createGameStore } from '../../store/game-store.ts'
import { EquipmentTab } from '../character/EquipmentTab.tsx'
import { NoticeProvider } from '../character/notice.tsx'
import { CardScreen } from './CardScreen.tsx'
import { ItemPopup } from './ItemPopup.tsx'
import { StorageScreen } from './StorageScreen.tsx'

const data = getGameData()
const BLADE = 1108 // Blade [4]
const FAMILIAR = 4020 // Blind on attack, and ATK +5
const SAVAGE_BABE = 4017 // Stun on attack, nothing else
const SKELETON_WORKER = 4092 // all of it works
const ROLLING_STONE = 13154 // sold by a shop
const STUN_ARROW = 1758

const DEAD_CARD = 'Nothing this card does works in this version.'
const PART_CARD = 'Not in this version: Blind on attack.'

const store = () => runtime.store!.getState()
const give = (command: Command) => expect(store().dispatch(command)).toBeNull()
const pieceOf = (itemId: number): EquipmentPiece => Object.values(store().state.account.storage.pieces).find((piece) => piece.itemId === itemId)!

beforeEach(() => {
  runtime.store = createGameStore(data, 7)
  give({ kind: 'createCharacter', name: 'Ann', gender: 'Female', hair: { style: 1, color: 0 } })
  give({ kind: 'setDebug', on: true })
})
afterEach(cleanup)

describe('where a player decides about a card or a piece of gear', () => {
  it('the card picker names it on the row, and the question before the card goes in names it again', () => {
    give({ kind: 'debugGiveItem', itemId: BLADE })
    for (const itemId of [FAMILIAR, SAVAGE_BABE, SKELETON_WORKER]) give({ kind: 'debugGiveItem', itemId })
    render(<CardScreen pieceId={pieceOf(BLADE).id} />)
    expect(screen.getByTestId(`card-${SAVAGE_BABE}`).textContent).toContain(DEAD_CARD)
    expect(screen.getByTestId(`card-${FAMILIAR}`).textContent).toContain(PART_CARD)
    expect(screen.getByTestId(`card-${SKELETON_WORKER}`).textContent).not.toContain('version')

    for (const [itemId, note] of [[SAVAGE_BABE, DEAD_CARD], [FAMILIAR, PART_CARD], [SKELETON_WORKER, null]] as const) {
      fireEvent.click(screen.getByTestId(`card-${itemId}`))
      expect(screen.queryByTestId('card-note')?.textContent ?? null).toBe(note)
      expect(screen.getByText('This is permanent: a card cannot be taken out of a piece again.')).toBeTruthy()
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    }
  })

  it('the item window of a card, and of a shop item before it is bought', () => {
    const { rerender } = render(<ItemPopup itemId={SAVAGE_BABE} row={null} onClose={() => {}} />)
    expect(screen.getByTestId('effect-note').textContent).toBe(DEAD_CARD)
    rerender(<ItemPopup itemId={FAMILIAR} row={null} onClose={() => {}} />)
    expect(screen.getByTestId('effect-note').textContent).toBe(PART_CARD)
    rerender(<ItemPopup itemId={SKELETON_WORKER} row={null} onClose={() => {}} />)
    expect(screen.queryByTestId('effect-note')).toBeNull()
    rerender(<ItemPopup itemId={ROLLING_STONE} row={null} onClose={() => {}} />)
    expect(screen.getByRole('button', { name: /^Buy 1/ })).toBeTruthy()
    expect(screen.getByTestId('effect-note').textContent).toBe('Its special effects do not work in this version.')
  })

  it('the window of a piece tells of the cards in it', () => {
    give({ kind: 'debugGiveItem', itemId: BLADE, refine: 4, cards: [SAVAGE_BABE, FAMILIAR] })
    render(<StorageScreen />)
    fireEvent.click(screen.getByRole('button', { name: 'Equipment' }))
    fireEvent.click(screen.getAllByText(/\+4 Blade/)[0]!)
    expect(screen.getAllByTestId('effect-note').map((line) => line.textContent)).toEqual([
      'Savage Babe Card: nothing it does works in this version.',
      'Familiar Card, not in this version: Blind on attack.'
    ])
  })

  it('the list of gear to wear and the list of ammunition', () => {
    give({ kind: 'debugGiveItem', itemId: ROLLING_STONE })
    give({ kind: 'debugGiveItem', itemId: BLADE, cards: [FAMILIAR] })
    give({ kind: 'debugGiveItem', itemId: 1701 })
    const hero = (): Character => store().state.characters.c1!
    const view = render(<NoticeProvider><EquipmentTab character={hero()} initialSlot="rightHand" /></NoticeProvider>)
    expect(screen.getByText('Its special effects do not work in this version.')).toBeTruthy()
    expect(screen.getByText('Familiar Card, not in this version: Blind on attack.')).toBeTruthy()
    view.unmount()

    const bow = pieceOf(1701)
    const archer: Character = { ...hero(), job: 'Archer', baseLevel: 40, equipment: { rightHand: bow.id, leftHand: bow.id } }
    const state = store().state
    runtime.store!.setState({ state: { ...state, characters: { c1: archer }, account: { ...state.account, unlockedArrows: [1750, STUN_ARROW] } } })
    render(<NoticeProvider><EquipmentTab character={archer} /></NoticeProvider>)
    fireEvent.click(screen.getByTestId('choose-ammo'))
    expect(screen.getAllByText('Its special effects do not work in this version.')).toHaveLength(1)
  })
})
