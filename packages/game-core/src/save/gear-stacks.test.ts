import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { applyCommand } from '../engine/commands.ts'
import { addCharacter, debugGame, KNIGHT, play } from '../engine/test-kit.ts'
import { itemId } from '../fight/test-kit.ts'
import type { GameState } from '../state/types.ts'
import { tuning } from '../tuning.ts'
import { CURRENT_SAVE_VERSION } from './migrate.ts'
import { shapeProblem as releasedProblem } from './released-save-check.js'
import { parseSave, serializeSave } from './serialize.ts'

/**
 * Up to 0.3.0 the stolen gear in a thief's bag went into the storage as a stack when the thief was reborn or deleted:
 * it could be sold, but not worn, refined or carded. Loading such a save makes a piece of every one.
 */
const data = loadTestData()
const id = (name: string): number => itemId(data, name)

function withStacks(state: GameState, stacks: Record<number, number>): GameState {
  const { account } = state
  return { ...state, account: { ...account, storage: { ...account.storage, stacks: { ...account.storage.stacks, ...stacks } } } }
}
function load(state: GameState, withData = true): { state: GameState; repairs: string[] } {
  const result = parseSave(serializeSave(state), undefined, withData ? data : undefined)
  if ('error' in result) throw new Error(`${result.error}: ${result.detail}`)
  return { state: result.state, repairs: result.repairs ?? [] }
}
/** How many of each item the storage holds, stacks and pieces together. */
function held(state: GameState): Record<number, number> {
  const all: Record<number, number> = { ...state.account.storage.stacks }
  for (const piece of Object.values(state.account.storage.pieces)) all[piece.itemId] = (all[piece.itemId] ?? 0) + 1
  return all
}

/** A Knight with a +7 Main Gauche with a card, and beside it stacks an old rebirth left. */
function oldGame(): { before: GameState; owner: string; own: string } {
  const made = addCharacter(debugGame(), data, KNIGHT)
  const state = play(made.state, data, { kind: 'debugGiveItem', itemId: id('Main_Gauche'), refine: 7, cards: [id('Poring_Card')] })
  const own = Object.values(state.account.storage.pieces).find((piece) => piece.refine === 7)!.id
  return { before: withStacks(state, { [id('Main_Gauche')]: 3, [id('Guard')]: 1, [id('Red_Potion')]: 5, [id('Poring_Card')]: 2 }), owner: made.id, own }
}

describe('gear that an old rebirth or deletion left as a stack', () => {
  it('becomes pieces, unrefined and without cards; nothing is lost, doubled or sold, and the rest is untouched', () => {
    const { before, own } = oldGame()
    const { state, repairs } = load(before)
    const fresh = Object.values(state.account.storage.pieces).filter((piece) => before.account.storage.pieces[piece.id] === undefined)
    expect(fresh.map(({ itemId, refine, cards }) => ({ itemId, refine, cards })).sort((a, b) => a.itemId - b.itemId)).toEqual(
      [id('Main_Gauche'), id('Main_Gauche'), id('Main_Gauche'), id('Guard')].sort((a, b) => a - b).map((itemId) => ({ itemId, refine: 0, cards: [] }))
    )
    expect(held(state)).toEqual(held(before))
    expect(state.account.storage.stacks).toEqual({ [id('Red_Potion')]: 5, [id('Poring_Card')]: 2 })
    for (const [pieceId, piece] of Object.entries(before.account.storage.pieces)) expect(state.account.storage.pieces[pieceId]).toEqual(piece)
    expect(state.account.storage.pieces[own]).toMatchObject({ refine: 7, cards: [id('Poring_Card')] })
    expect(state.account.zeny).toBe(before.account.zeny)
    expect(state.characters).toEqual(before.characters)
    expect(repairs).toEqual(['Made 4 pieces of gear out of stacks in the storage'])
  })

  it('can be worn then', () => {
    const { before, owner } = oldGame()
    const { state } = load(before)
    const fresh = Object.values(state.account.storage.pieces).find((piece) => piece.itemId === id('Main_Gauche') && piece.refine === 0)!
    const worn = applyCommand(state, data, { kind: 'equip', characterId: owner, pieceId: fresh.id })
    expect(worn.error).toBeNull()
    expect(worn.state.characters[owner]!.equipment.rightHand).toBe(fresh.id)
  })

  it('loading once more changes nothing; the save version stays, and the last release can read what is saved then', () => {
    const first = load(oldGame().before).state
    expect(load(first)).toEqual({ state: first, repairs: [] })
    expect(first.version).toBe(CURRENT_SAVE_VERSION)
    expect(CURRENT_SAVE_VERSION).toBe(5)
    expect(releasedProblem(JSON.parse(JSON.stringify(first)))).toBeNull()
  })

  it('leaves alone an amount no thief can have reached, an item the data does not know, and every stack when there is no data', () => {
    const { before } = oldGame()
    const odd = withStacks(debugGame(), { [id('Knife')]: tuning.maxItemAmount + 1, 999_999: 2 })
    expect(load(odd)).toEqual({ state: odd, repairs: [] })
    expect(load(before, false)).toEqual({ state: before, repairs: [] })
  })
})
