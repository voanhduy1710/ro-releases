import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { computeDerived } from '../derive/derived.ts'
import { deepFreeze, itemId } from '../fight/test-kit.ts'
import type { GameState } from '../state/types.ts'
import { advance } from './advance.ts'
import type { Command } from './command-types.ts'
import { applyCommand } from './commands.ts'
import { createNewGame } from './new-game.ts'
import { addCharacter, characterIn, debugGame, farmAt, KNIGHT, pieceOf, playRoster as play } from './test-kit.ts'

const data = loadTestData()
const create: Command = { kind: 'createCharacter', name: 'Alice', gender: 'Female', hair: { style: 3, color: 2 } }

/** The error kind of a refused command, after checking that the state came back untouched. */
function refusal(state: GameState, command: Command): string | undefined {
  const result = applyCommand(deepFreeze(state), data, command)
  expect(result.state).toBe(state)
  return result.error?.kind
}

describe('createNewGame', () => {
  it('is version 4 with 12 slots, no zeny, empty storage, the plain Arrow unlocked, no characters and real rates', () => {
    expect(createNewGame(42)).toEqual({
      version: 4,
      clockMs: 0,
      rngState: 42,
      nextIds: { character: 1, party: 1, piece: 1 },
      settings: { expRate: 100, dropRate: 100, debug: false },
      account: { zeny: 0, slots: 12, storage: { stacks: {}, pieces: {} }, unlockedArrows: [1750], autoSellRules: [], pets: {}, tameOrders: [] },
      characters: {},
      parties: {},
      bosses: {}
    })
  })
})

describe('createCharacter', () => {
  it('makes a Novice at full HP and SP with a party of its own in Prontera', () => {
    const state = play(deepFreeze(createNewGame(1)), data, create)
    const alice = characterIn(state, 'c1')
    const derived = computeDerived(alice, state, data)
    expect(alice).toMatchObject({ name: 'Alice', gender: 'Female', job: 'Novice', baseLevel: 1, partyId: 'p1' })
    expect([alice.hp, alice.sp]).toEqual([derived.maxHp, derived.maxSp])
    expect(alice.hp).toBeGreaterThan(1)
    expect(state.parties.p1).toEqual({
      id: 'p1', name: 'Alice', members: ['c1'], targetMap: null, town: 'prontera', location: 'prontera',
      activity: { kind: 'idle' }, encounter: null, wipeStreak: 0, useKafra: true
    })
    expect(state.nextIds).toEqual({ character: 2, party: 2, piece: 3 })
  })

  it('gives the starter kit, worn: a Knife and a Cotton Shirt as pieces in the storage, and no zeny', () => {
    const state = play(deepFreeze(createNewGame(1)), data, create)
    expect(state.account.storage.pieces).toEqual({
      i1: { id: 'i1', itemId: itemId(data, 'Knife'), refine: 0, cards: [] },
      i2: { id: 'i2', itemId: itemId(data, 'Cotton_Shirt'), refine: 0, cards: [] }
    })
    expect(characterIn(state, 'c1').equipment).toEqual({ rightHand: 'i1', armor: 'i2' })
    expect(state.account.zeny).toBe(0)
    expect(computeDerived(characterIn(state, 'c1'), state, data).weightCarried).toBe(500)
    // The second character gets a kit of its own.
    const two = play(state, data, { ...create, name: 'Bob' })
    expect(characterIn(two, 'c2').equipment).toEqual({ rightHand: 'i3', armor: 'i4' })
  })

  it('refuses the 13th character with 12 slots', () => {
    let state = createNewGame(1)
    for (let i = 0; i < 12; i++) state = play(state, data, create)
    expect(Object.keys(state.characters)).toHaveLength(12)
    expect(refusal(state, create)).toBe('noFreeSlot')
  })

  it('refuses a bad name, gender or hair', () => {
    const state = createNewGame(1)
    expect(refusal(state, { ...create, name: '   ' })).toBe('invalidInput')
    expect(refusal(state, { ...create, name: 'x'.repeat(24) })).toBe('invalidInput')
    expect(refusal(state, { ...create, gender: 'Other' as never })).toBe('invalidInput')
    expect(refusal(state, { ...create, hair: { style: 1.5, color: 0 } })).toBe('invalidInput')
  })
})

describe('raiseStat and learnSkill', () => {
  it('spend points through the character rules and report their refusals', () => {
    let state = play(createNewGame(1), data, create)
    state = play(state, data, { kind: 'raiseStat', characterId: 'c1', stat: 'str' })
    expect(characterIn(state, 'c1')).toMatchObject({ stats: { str: 2 }, statPoints: 46 })

    expect(refusal(state, { kind: 'learnSkill', characterId: 'c1', skillId: 1 })).toBe('rule')
    expect(applyCommand(state, data, { kind: 'learnSkill', characterId: 'c1', skillId: 1 }).error).toMatchObject({ rule: 'no-skill-points' })
    expect(refusal(state, { kind: 'raiseStat', characterId: 'c1', stat: 'charm' as never })).toBe('invalidInput')
  })

  it('refuse an unknown character', () => {
    const state = play(createNewGame(1), data, create)
    expect(refusal(state, { kind: 'raiseStat', characterId: 'c9', stat: 'str' })).toBe('unknownCharacter')
    expect(refusal(state, { kind: 'learnSkill', characterId: 'toString', skillId: 1 })).toBe('unknownCharacter')
    expect(refusal(state, { kind: 'unequip', characterId: 'c9', slot: 'armor' })).toBe('unknownCharacter')
  })

  it('keep HP inside the new maximum when VIT is raised', () => {
    let state = play(createNewGame(1), data, create)
    const before = characterIn(state, 'c1').hp
    state = play(state, data, { kind: 'raiseStat', characterId: 'c1', stat: 'vit' })
    expect(characterIn(state, 'c1').hp).toBe(before)
    expect(computeDerived(characterIn(state, 'c1'), state, data).maxHp).toBeGreaterThanOrEqual(before)
  })
})

describe('debug commands', () => {
  it('are refused with debug off', () => {
    const state = play(createNewGame(1), data, create)
    expect(refusal(state, { kind: 'debugGiveItem', itemId: itemId(data, 'Knife') })).toBe('debugOff')
    expect(refusal(state, { kind: 'debugSetLevel', characterId: 'c1', baseLevel: 50 })).toBe('debugOff')
  })

  it('give equipment as pieces with fresh ids and everything else as stacks', () => {
    const state = play(
      debugGame(),
      data,
      { kind: 'debugGiveItem', itemId: itemId(data, 'Knife'), amount: 2, refine: 7 },
      { kind: 'debugGiveItem', itemId: itemId(data, 'Jellopy'), amount: 30 },
      { kind: 'debugGiveItem', itemId: itemId(data, 'Arrow'), amount: 500 },
      { kind: 'debugGiveItem', itemId: itemId(data, 'Jellopy') }
    )
    expect(state.account.storage.pieces).toEqual({
      i1: { id: 'i1', itemId: itemId(data, 'Knife'), refine: 7, cards: [] },
      i2: { id: 'i2', itemId: itemId(data, 'Knife'), refine: 7, cards: [] }
    })
    expect(state.account.storage.stacks).toEqual({ [itemId(data, 'Jellopy')]: 31, [itemId(data, 'Arrow')]: 500 })
    expect(state.nextIds.piece).toBe(3)
  })

  it('refuse an unknown item and silly numbers', () => {
    const state = debugGame()
    expect(refusal(state, { kind: 'debugGiveItem', itemId: 999_999 })).toBe('unknownItem')
    expect(refusal(state, { kind: 'debugGiveItem', itemId: itemId(data, 'Knife'), amount: 0 })).toBe('invalidInput')
    expect(refusal(state, { kind: 'debugGiveItem', itemId: itemId(data, 'Knife'), refine: 11 })).toBe('invalidInput')
    expect(refusal(state, { kind: 'debugGiveItem', itemId: itemId(data, 'Knife'), cards: [itemId(data, 'Jellopy')] })).toBe('invalidInput')
  })

  it('set level and job, with the stat points of that level and full HP', () => {
    let state = play(debugGame(), data, create, { kind: 'raiseStat', characterId: 'c1', stat: 'str' })
    state = play(state, data, { kind: 'debugSetLevel', characterId: 'c1', baseLevel: 99, jobLevel: 50, job: 'Knight' })
    const knight = characterIn(state, 'c1')
    expect(knight).toMatchObject({ job: 'Knight', baseLevel: 99, jobLevel: 50, baseExp: 0, jobExp: 0, skillPoints: 49 })
    expect(knight.statPoints).toBe((data.statPoints.points[98] as number) - 2)
    expect(knight.hp).toBe(computeDerived(knight, state, data).maxHp)

    expect(refusal(state, { kind: 'debugSetLevel', characterId: 'c1', baseLevel: 100 })).toBe('invalidInput')
    expect(refusal(state, { kind: 'debugSetLevel', characterId: 'c1', baseLevel: 50, jobLevel: 51 })).toBe('invalidInput')
    expect(refusal(state, { kind: 'debugSetLevel', characterId: 'c1', baseLevel: 50, job: 'Wizzard' })).toBe('unknownJob')
  })

  it('reset the stats when the new level cannot pay for them', () => {
    let { state } = addCharacter(debugGame(), data, { job: 'Swordman', baseLevel: 50, jobLevel: 20, stats: { str: 50 } })
    state = play(state, data, { kind: 'debugSetLevel', characterId: 'c1', baseLevel: 2 })
    expect(characterIn(state, 'c1')).toMatchObject({ stats: { str: 1 }, statPoints: data.statPoints.points[1] })
  })
})

describe('equip and unequip', () => {
  const dressedKnight = (): GameState => addCharacter(debugGame(), data, KNIGHT).state

  it('wear a piece from the storage and take it off again', () => {
    let state = dressedKnight()
    // i1 and i2 are the starter kit; the Claymore took the Knife's place.
    expect(characterIn(state, 'c1').equipment).toEqual({ armor: 'i2', rightHand: 'i3' })
    state = play(state, data, { kind: 'unequip', characterId: 'c1', slot: 'rightHand' })
    expect(characterIn(state, 'c1').equipment).toEqual({ armor: 'i2' })
    expect(state.account.storage.pieces.i3).toBeDefined()
    expect(refusal(state, { kind: 'unequip', characterId: 'c1', slot: 'rightHand' })).toBe('nothingWorn')
  })

  it('refuse a piece that is not in the storage', () => {
    expect(refusal(dressedKnight(), { kind: 'equip', characterId: 'c1', pieceId: 'i99' })).toBe('notInStorage')
  })

  it('refuse what the rules refuse: wrong job, full hands', () => {
    let state = play(dressedKnight(), data, { kind: 'debugGiveItem', itemId: itemId(data, 'Bow') }, { kind: 'debugGiveItem', itemId: itemId(data, 'Guard') })
    const bow = applyCommand(state, data, { kind: 'equip', characterId: 'c1', pieceId: pieceOf(state, data, 'Bow').id })
    expect(bow.error).toMatchObject({ kind: 'rule', rule: 'wrongJob' })
    const guard = applyCommand(state, data, { kind: 'equip', characterId: 'c1', pieceId: pieceOf(state, data, 'Guard').id })
    expect(guard.error).toMatchObject({ kind: 'rule', rule: 'handsFull' })
    state = play(state, data, { kind: 'unequip', characterId: 'c1', slot: 'rightHand' })
    state = play(state, data, { kind: 'equip', characterId: 'c1', pieceId: pieceOf(state, data, 'Guard').id })
    expect(characterIn(state, 'c1').equipment).toEqual({ armor: 'i2', leftHand: pieceOf(state, data, 'Guard').id })
  })

  it('swap a two-handed weapon for a one-handed one in the same command', () => {
    let state = play(dressedKnight(), data, { kind: 'debugGiveItem', itemId: itemId(data, 'Blade_') })
    state = play(state, data, { kind: 'equip', characterId: 'c1', pieceId: pieceOf(state, data, 'Blade_').id })
    expect(characterIn(state, 'c1').equipment).toEqual({ armor: 'i2', rightHand: pieceOf(state, data, 'Blade_').id })
  })

  it('refuse a piece another character is wearing', () => {
    const { state } = addCharacter(dressedKnight(), data, { ...KNIGHT, name: 'Second', gear: [] })
    expect(refusal(state, { kind: 'equip', characterId: 'c2', pieceId: 'i3' })).toBe('wornByOther')
  })

  it('rebuild the fighter of a character who changes gear in the middle of a fight', () => {
    let state = farmAt(dressedKnight(), data, 'in_sphinx4')
    while (state.parties.p1?.encounter == null) state = advance(state, data, 100).state
    const before = state.parties.p1.encounter.players[0]
    state = play(deepFreeze(state), data, { kind: 'unequip', characterId: 'c1', slot: 'rightHand' })
    const after = state.parties.p1?.encounter?.players[0]
    expect(before?.weapon.type).toBe('2hSword')
    expect(after?.weapon.type).toBe('Fist')
    expect(after?.hp).toBe(before?.hp)
  })
})

describe('setRates', () => {

  it('sets the rates and refuses nonsense', () => {
    const state = createNewGame(1)
    expect(play(state, data, { kind: 'setRates', expRate: 500, dropRate: 300 }).settings).toEqual({ expRate: 500, dropRate: 300, debug: false })
    expect(refusal(state, { kind: 'setRates', expRate: -1, dropRate: 100 })).toBe('invalidInput')
    expect(refusal(state, { kind: 'setRates', expRate: 100, dropRate: Number.NaN })).toBe('invalidInput')
  })

  it('keeps where server rates came from, and forgets it when set without a source', () => {
    const state = createNewGame(1)
    const from = '2026-12-01T10:00:00.123+00:00'
    const served = play(state, data, { kind: 'setRates', expRate: 200, dropRate: 150, from })
    expect(served.settings).toEqual({ expRate: 200, dropRate: 150, debug: false, ratesFrom: from })
    expect(play(served, data, { kind: 'setRates', expRate: 100, dropRate: 100 }).settings).toEqual({ expRate: 100, dropRate: 100, debug: false })
    expect(refusal(state, { kind: 'setRates', expRate: 100, dropRate: 100, from: '' })).toBe('invalidInput')
    expect(refusal(state, { kind: 'setRates', expRate: 100, dropRate: 100, from: 'x'.repeat(65) })).toBe('invalidInput')
    expect(refusal(state, { kind: 'setRates', expRate: 100, dropRate: 100, from: 5 as unknown as string })).toBe('invalidInput')
  })
})

describe('applyCommand', () => {
  it('refuses a command it does not know, and things that are not commands, without throwing', () => {
    const state = createNewGame(1)
    expect(refusal(state, { kind: 'flyToTheMoon' } as never)).toBe('unknownCommand')
    expect(refusal(state, null as never)).toBe('unknownCommand')
    expect(refusal(state, 'equip' as never)).toBe('unknownCommand')
    expect(refusal(state, { kind: 'equip' } as never)).toBe('unknownCharacter')
    expect(refusal(state, { kind: 'createCharacter' } as never)).toBe('invalidInput')
  })

  it('shares what it did not touch', () => {
    const { state } = addCharacter(addCharacter(debugGame(), data, KNIGHT).state, data, { ...KNIGHT, name: 'Second', gear: [] })
    const after = play(deepFreeze(state), data, { kind: 'raiseStat', characterId: 'c1', stat: 'luk' })
    expect(after.characters.c2).toBe(state.characters.c2)
    expect(after.parties).toBe(state.parties)
    expect(after.account).toBe(state.account)
  })
})
