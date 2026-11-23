import { applyCommand, computeDerived, createNewGame, type Command, type GameState } from '@ro-idle/game-core'
import { describe, expect, it } from 'vitest'
import { getGameData } from '../../data/game-data.ts'
import { ammoOptions, equipOptions, gearSummary, wornIn } from './equip-options.ts'

const data = getGameData()

/** A new Novice with nothing worn and nothing in storage (whatever starter gear the game hands out is put away), the debug switch on, and the given commands applied. */
function game(...commands: Command[]): GameState {
  const made = applyCommand(createNewGame(1), data, { kind: 'createCharacter', name: 'Aldric', gender: 'Male', hair: { style: 1, color: 0 } }).state
  let state: GameState = {
    ...made,
    account: { ...made.account, storage: { ...made.account.storage, pieces: {} } },
    characters: { c1: { ...made.characters.c1!, equipment: {} } }
  }
  for (const command of [{ kind: 'setDebug', on: true } as const, ...commands]) {
    const result = applyCommand(state, data, command)
    expect(result.error).toBeNull()
    state = result.state
  }
  return state
}
const give = (itemId: number, extra: { refine?: number; cards?: number[] } = {}): Command => ({ kind: 'debugGiveItem', itemId, ...extra })

describe('equipOptions', () => {
  it("offers a Knife for the right hand and refuses a Bow for a Novice with the engine's reason", () => {
    const state = game(give(1201), give(1701))
    const options = equipOptions(state.characters.c1!, 'rightHand', state, data)
    const knife = options.find((option) => option.name === 'Knife')!
    const bow = options.find((option) => option.name === 'Bow')!
    expect(knife).toMatchObject({ allowed: true, reason: null, wornNow: false })
    expect(bow.allowed).toBe(false)
    expect(bow.reason).toBe('Bow needs base level 4.')
    expect(options[0]).toBe(knife)
  })

  it('refuses a two-handed sword for a Mage', () => {
    const state = game(give(1157))
    const mage = { ...state.characters.c1!, job: 'Mage', baseLevel: 40 }
    const [option] = equipOptions(mage, 'rightHand', state, data)
    expect(option).toMatchObject({ allowed: false })
    expect(option!.reason).toMatch(/cannot be worn by this job/)
  })

  it('marks the worn piece, shows refine and cards, and says who else wears a piece', () => {
    let state = game(give(1201, { refine: 4, cards: [4001] }))
    const pieceId = Object.keys(state.account.storage.pieces)[0]!
    state = applyCommand(state, data, { kind: 'equip', characterId: 'c1', pieceId, slot: 'rightHand' }).state
    const character = state.characters.c1!
    const [worn] = equipOptions(character, 'rightHand', state, data)
    expect(worn).toMatchObject({ name: '+4 Knife', wornNow: true, allowed: true })
    expect(worn!.cards).toEqual(['[Poring Card]'])
    expect(wornIn(character, 'rightHand', state, data)).toMatchObject({ name: 'Knife', refine: 4 })
    const other = { ...character, id: 'c2', name: 'Mira', equipment: {} }
    const [taken] = equipOptions(other, 'rightHand', { ...state, characters: { ...state.characters, c2: other } }, data)
    expect(taken).toMatchObject({ allowed: false, reason: 'Worn by Aldric' })
  })

  it('lists nothing for a place no stored piece fits', () => {
    const state = game(give(1201))
    expect(equipOptions(state.characters.c1!, 'shoes', state, data)).toEqual([])
  })
})

describe('ammoOptions', () => {
  it('offers Arrow, usable only with a bow in hand', () => {
    const state = game()
    const archer = { ...state.characters.c1!, job: 'Archer' }
    const [arrow] = ammoOptions(archer, state, data)
    expect(arrow).toMatchObject({ itemId: 1750, name: 'Arrow', selected: false, allowed: false })
    expect(arrow!.reason).toMatch(/does not fit the weapon/)
  })

  it('allows Arrow once a bow is worn', () => {
    let state = game(give(1701))
    const pieceId = Object.keys(state.account.storage.pieces)[0]!
    state = applyCommand(state, data, { kind: 'debugSetLevel', characterId: 'c1', baseLevel: 10, jobLevel: 10, job: 'Archer' }).state
    state = applyCommand(state, data, { kind: 'equip', characterId: 'c1', pieceId }).state
    const [arrow] = ammoOptions(state.characters.c1!, state, data)
    expect(arrow).toMatchObject({ allowed: true, reason: null })
  })
})

describe('gearSummary', () => {
  it('says nothing for bare hands and names weapon attack and defence for gear', () => {
    let state = game(give(1201), give(2301))
    expect(gearSummary(computeDerived(state.characters.c1!, state, data))).toEqual([])
    for (const pieceId of Object.keys(state.account.storage.pieces)) {
      state = applyCommand(state, data, { kind: 'equip', characterId: 'c1', pieceId }).state
    }
    const lines = gearSummary(computeDerived(state.characters.c1!, state, data))
    expect(lines).toContain('Weapon ATK 17')
    expect(lines.some((line) => line.startsWith('DEF'))).toBe(true)
  })
})
