import { applyCommand, createNewGame, type GameState } from '@ro-idle/game-core'
import { describe, expect, it } from 'vitest'
import { getGameData } from '../../data/game-data.ts'
import { buyCommand, effectLine, parseAmount, sellCommand } from './item-facts.ts'
import { allRows, nextSort, shopRows, storageRows } from './storage-rows.ts'

const data = getGameData()
const JELLOPY = 909
const RED_POTION = 501
const KNIFE = 1201
const PORING_CARD = 4001

/** A new game whose storage holds a few stacks and two pieces. */
function stateWithItems(): GameState {
  const state = createNewGame(1)
  return {
    ...state,
    account: {
      ...state.account,
      zeny: 1000,
      storage: {
        stacks: { [JELLOPY]: 1243, [RED_POTION]: 58, [PORING_CARD]: 1 },
        pieces: {
          i1: { id: 'i1', itemId: KNIFE, refine: 4, cards: [PORING_CARD] },
          i2: { id: 'i2', itemId: KNIFE, refine: 0, cards: [] }
        }
      }
    }
  }
}

const view = { filter: 'all', sort: 'name', query: '' } as const

describe('storageRows', () => {
  const rows = allRows(stateWithItems(), data)

  it('has one row per stack and one per piece, with stable keys', () => {
    expect(rows.map((r) => r.key).sort()).toEqual(['p:i1', 'p:i2', `s:${JELLOPY}`, `s:${PORING_CARD}`, `s:${RED_POTION}`].sort())
  })

  it('shows a piece with its refine, slots and cards', () => {
    const piece = rows.find((r) => r.key === 'p:i1')
    expect(piece).toMatchObject({ name: '+4 Knife [3]', refine: 4, cards: ['Poring Card'], amount: 1 })
  })

  it('filters by tab from the item type', () => {
    expect(storageRows(rows, { ...view, filter: 'usable' }).map((r) => r.itemId)).toEqual([RED_POTION])
    expect(storageRows(rows, { ...view, filter: 'equipment' }).map((r) => r.key)).toEqual(['p:i1', 'p:i2'])
    expect(storageRows(rows, { ...view, filter: 'cards' }).map((r) => r.itemId)).toEqual([PORING_CARD])
    expect(storageRows(rows, { ...view, filter: 'etc' }).map((r) => r.itemId)).toEqual([JELLOPY])
  })

  it('searches by name, and a piece by the cards in it', () => {
    expect(storageRows(rows, { ...view, query: 'jello' }).map((r) => r.itemId)).toEqual([JELLOPY])
    expect(storageRows(rows, { ...view, query: 'poring card' }).map((r) => r.key).sort()).toEqual(['p:i1', `s:${PORING_CARD}`].sort())
  })

  it('sorts by name, amount, sell value and type', () => {
    expect(storageRows(rows, { ...view, sort: 'name' })[0]?.baseName).toBe('Jellopy')
    expect(storageRows(rows, { ...view, sort: 'amount' })[0]?.itemId).toBe(JELLOPY)
    const byValue = storageRows(rows, { ...view, sort: 'value' }).map((r) => r.sellEach)
    expect(byValue).toEqual([...byValue].sort((a, b) => b - a))
    const types = storageRows(rows, { ...view, sort: 'type' }).map((r) => r.type)
    expect(types).toEqual([...types].sort())
    expect(nextSort('name')).toBe('amount')
    expect(nextSort('type')).toBe('name')
  })

  it('marks a worn piece', () => {
    const made = applyCommand(stateWithItems(), data, { kind: 'createCharacter', name: 'Tester', gender: 'Male', hair: { style: 1, color: 0 } })
    expect(made.error).toBeNull()
    const [id] = Object.keys(made.state.characters)
    const character = made.state.characters[id as string]!
    const worn: GameState = { ...made.state, characters: { [character.id]: { ...character, equipment: { rightHand: 'i1' } } } }
    expect(allRows(worn, data).find((r) => r.key === 'p:i1')?.worn).toBe(true)
    expect(allRows(worn, data).find((r) => r.key === 'p:i2')?.worn).toBe(false)
  })
})

describe('shopRows', () => {
  const state = stateWithItems()

  it('lists what shops sell, with the price, by name', () => {
    const rows = shopRows(state, data, { filter: 'all', query: 'red potion' })
    expect(rows.map((r) => r.itemId)).toContain(RED_POTION)
    expect(rows.find((r) => r.itemId === RED_POTION)?.price).toBeGreaterThan(0)
  })

  it('filters by tab', () => {
    expect(shopRows(state, data, { filter: 'cards', query: '' })).toEqual([])
    expect(shopRows(state, data, { filter: 'usable', query: '' }).every((r) => r.filter === 'usable')).toBe(true)
  })
})

describe('item actions', () => {
  it('parses an amount: whole numbers above 0 only', () => {
    expect(parseAmount('10')).toBe(10)
    expect(parseAmount(' 7 ')).toBe(7)
    for (const bad of ['', '0', '-3', '2.5', 'ten', '1e3', '99999999999']) expect(parseAmount(bad)).toBeNull()
  })

  it('sells 10 Jellopy with one sell command, and a piece by its id', () => {
    const rows = allRows(stateWithItems(), data)
    const jellopy = rows.find((r) => r.itemId === JELLOPY)
    const piece = rows.find((r) => r.key === 'p:i1')
    expect(jellopy && sellCommand(jellopy, 10)).toEqual({ kind: 'sell', itemId: JELLOPY, amount: 10 })
    expect(piece && sellCommand(piece, 1)).toEqual({ kind: 'sell', pieceId: 'i1' })
    expect(buyCommand(RED_POTION, 5)).toEqual({ kind: 'buy', itemId: RED_POTION, amount: 5 })
  })

  it('writes a plain line for a potion and nothing for a Jellopy', () => {
    expect(effectLine(data.item(RED_POTION)!)).toBe('Restores 45 to 65 HP.')
    expect(effectLine(data.item(JELLOPY)!)).toBeNull()
  })
})
