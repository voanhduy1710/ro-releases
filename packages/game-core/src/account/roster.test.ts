import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { applyCommand } from '../engine/commands.ts'
import { createNewGame } from '../engine/new-game.ts'
import { debugGame, duel, farmAt, playRoster as play } from '../engine/test-kit.ts'
import { deepFreeze } from '../fight/test-kit.ts'
import type { GameState } from '../state/types.ts'
import { homunculusRow, newHomunculus } from '../companions/homunculus.ts'
import { gameWith, withCharacter, withPet, withStorage } from '../companions/test-kit.ts'
import { nextUpkeepAt } from '../companions/upkeep.ts'
import { advance } from '../engine/advance.ts'

const data = loadTestData()
const PORING = 1002
const LUNATIC = 1063
/** Unripe Apple, the Poring's taming item; Rainbow Carrot (622), the Lunatic's. */
const UNRIPE_APPLE = 619
const LUNATIC_TAMER = 622
const make = (name: string) => ({ kind: 'createCharacter', name, gender: 'Male', hair: { style: 1, color: 1 } }) as const

function withZeny(state: GameState, zeny: number): GameState {
  return { ...state, account: { ...state.account, zeny } }
}

/** Every character names an existing party that lists it, and every member exists and names that party. */
function expectConsistent(state: GameState): void {
  for (const c of Object.values(state.characters)) {
    if (c.partyId === null) continue
    expect(state.parties[c.partyId]?.members).toContain(c.id)
  }
  for (const p of Object.values(state.parties)) {
    for (const id of p.members) expect(state.characters[id]?.partyId).toBe(p.id)
  }
}

describe('character slots', () => {
  it('refuses a 13th character with noFreeSlot at 12 slots', () => {
    let state = createNewGame(1)
    for (let n = 0; n < 12; n++) state = play(state, data, make(`C${n}`))
    expect(applyCommand(state, data, make('Extra')).error?.kind).toBe('noFreeSlot')
  })

  it('refuses buySlot with 999,999 zeny and sells one for 1,000,000', () => {
    const poor = deepFreeze(withZeny(createNewGame(1), 999_999))
    const refused = applyCommand(poor, data, { kind: 'buySlot' })
    expect(refused.error).toMatchObject({ kind: 'notEnoughZeny', need: 1_000_000, have: 999_999 })
    expect(refused.state).toBe(poor)

    const rich = deepFreeze(withZeny(createNewGame(1), 1_000_000))
    const bought = applyCommand(rich, data, { kind: 'buySlot' })
    expect(bought.error).toBeNull()
    expect(bought.state.account).toMatchObject({ zeny: 0, slots: 13 })
    expect(rich.account.slots).toBe(12)
  })

  it('lets the 18th purchase reach 30 slots and refuses the 19th with slotLimit', () => {
    let state = withZeny(createNewGame(1), 19_000_000)
    for (let n = 0; n < 18; n++) state = play(state, data, { kind: 'buySlot' })
    expect(state.account.slots).toBe(30)
    const refused = applyCommand(state, data, { kind: 'buySlot' })
    expect(refused.error).toMatchObject({ kind: 'slotLimit', max: 30 })
    expect(refused.state.account.zeny).toBe(1_000_000)
    const broke = { ...state, account: { ...state.account, zeny: 0 } }
    expect(applyCommand(broke, data, { kind: 'buySlot' }).error?.kind).toBe('slotLimit')
  })

  it('frees a slot when a character is deleted, and never reuses ids', () => {
    let state = createNewGame(1)
    for (let n = 0; n < 12; n++) state = play(state, data, make(`C${n}`))
    state = play(state, data, { kind: 'deleteCharacter', characterId: 'c12' })
    state = play(state, data, make('Again'))
    expect(Object.keys(state.characters)).toContain('c13')
    expect(Object.keys(state.characters)).not.toContain('c12')
    expect(state.parties.p13).toBeDefined()
    expect(state.parties.p12).toBeUndefined()
  })
})

describe('deleting a character', () => {
  it('removes the deleted character’s solo party from the Fight tabs’ source', () => {
    const before = deepFreeze(play(createNewGame(7), data, make('Keep'), make('Delete')))
    expect(Object.keys(before.parties)).toEqual(['p1', 'p2'])
    const result = applyCommand(before, data, { kind: 'deleteCharacter', characterId: 'c2' })
    expect(result.error).toBeNull()
    expect(Object.keys(result.state.parties)).toEqual(['p1'])
    expect(result.state.parties.p1).toBe(before.parties.p1)
    expect(before.parties.p2?.members).toEqual(['c2'])
  })

  it('refuses an unknown one', () => {
    expect(applyCommand(createNewGame(1), data, { kind: 'deleteCharacter', characterId: 'c9' }).error?.kind).toBe('unknownCharacter')
  })

  it('leaves a worn Knife [3] with its card in the storage and moves carried items there', () => {
    let state = play(debugGame(), data, make('Smith'))
    const card = 4001
    state = play(state, data, { kind: 'debugGiveItem', itemId: 1201, refine: 4, cards: [card, card, card] })
    const knife = Object.values(state.account.storage.pieces).find((p) => p.cards.length === 3)!
    state = play(state, data, { kind: 'equip', characterId: 'c1', pieceId: knife.id })
    state = play(state, data, { kind: 'debugGiveItem', itemId: 501, amount: 5 }, { kind: 'carryItem', characterId: 'c1', itemId: 501, amount: 5 })
    expect(state.account.storage.stacks[501] ?? 0).toBe(0)

    const before = deepFreeze(state)
    const result = applyCommand(before, data, { kind: 'deleteCharacter', characterId: 'c1' })
    expect(result.error).toBeNull()
    expect(result.state.characters.c1).toBeUndefined()
    expect(result.state.account.storage.pieces[knife.id]).toEqual({ ...knife })
    expect(result.state.account.storage.stacks[501]).toBe(5)
    expect(Object.values(result.state.characters).some((c) => Object.values(c.equipment).includes(knife.id))).toBe(false)
    // The party had only this member: its fight and background go with it.
    expect(result.state.parties.p1).toBeUndefined()
    expectConsistent(result.state)
    expect(before.characters.c1).toBeDefined()
  })

  it('gear in its bag becomes pieces in the storage, not a stack', () => {
    const state = play(debugGame(), data, make('Smith'))
    const smith = state.characters.c1!
    const before = deepFreeze({ ...state, characters: { ...state.characters, c1: { ...smith, carried: { 1201: 3 } } } })
    const after = applyCommand(before, data, { kind: 'deleteCharacter', characterId: 'c1' }).state
    const knives = (one: GameState): number => Object.values(one.account.storage.pieces).filter((piece) => piece.itemId === 1201).length
    expect(knives(after)).toBe(knives(before) + 3)
    expect(after.account.storage.stacks[1201]).toBeUndefined()
  })

  it('returns the taming item of its tame order to the storage, puts its pet back in its egg, and takes its homunculus and mercenary with it', () => {
    const lif = homunculusRow(data, 'Lif')
    if (lif === undefined) throw new Error('no Lif')
    let state = withStorage(gameWith(data, 2), { [UNRIPE_APPLE]: 1 }, 50_000)
    state = withCharacter(state, 'c1', { baseLevel: 40, job: 'Alchemist', homunculus: newHomunculus(lif, 0) })
    state = withPet(state, 'c1', { id: 'pet1', mobId: PORING, hunger: 60, upkeepStopped: 'noFood' })
    state = play(
      state,
      data,
      { kind: 'orderTame', characterId: 'c1', mobId: PORING },
      { kind: 'hireMercenary', characterId: 'c1', type: 'Archer', grade: 3, autoRenew: true }
    )
    // c2's own order is left alone.
    state = withStorage(state, { [LUNATIC_TAMER]: 1 })
    state = play(state, data, { kind: 'orderTame', characterId: 'c2', mobId: LUNATIC })
    expect(state.account.storage.stacks[UNRIPE_APPLE]).toBeUndefined()

    const result = applyCommand(deepFreeze(state), data, { kind: 'deleteCharacter', characterId: 'c1' })
    expect(result.error).toBeNull()
    expect(result.state.account.storage.stacks[UNRIPE_APPLE]).toBe(1)
    expect(result.state.account.tameOrders).toEqual([{ mobId: LUNATIC, characterId: 'c2' }])
    // The pet stays with the account, in its egg, as `assignPet(…, null)` leaves it.
    const egg = applyCommand(state, data, { kind: 'assignPet', characterId: 'c1', petId: null }).state.account.pets?.pet1
    expect(result.state.account.pets?.pet1).toEqual(egg)
    expect(result.state.account.pets?.pet1).toMatchObject({ nextHungerAtMs: null, upkeepStopped: null, hunger: 60 })
    // Nobody keeps companion upkeep for the deleted character.
    expect(nextUpkeepAt(result.state, data)).toBe(Infinity)
    expect(advance(result.state, data, 3_600_000).events.filter((e) => e.kind.startsWith('mercenary') || e.kind === 'upkeepStopped')).toEqual([])
    expectConsistent(result.state)
  })

  it('loses the fight for a fighter that stays (owner decision L3)', () => {
    let state = play(createNewGame(7), data, make('A'), make('B'))
    state = play(state, data, { kind: 'assignToParty', characterId: 'c2', partyId: 'p1' })
    state = farmAt(state, data, 'prt_fild08')
    const fight = duel(state, data, 1002, 0)
    const hurt = { ...fight.encounter.players[0]!, hp: 9 }
    const p1 = { ...state.parties.p1!, encounter: { ...fight.encounter, players: [hurt] } }
    state = { ...state, parties: { ...state.parties, p1 } }
    const result = applyCommand(deepFreeze(state), data, { kind: 'deleteCharacter', characterId: 'c2' })
    expect(result.error).toBeNull()
    expect(result.state.parties.p1).toMatchObject({ members: ['c1'], encounter: null, activity: { kind: 'restocking' }, location: p1.town, wipeStreak: 1 })
    expect(result.state.characters.c1!.hp).toBe(0)
    expectConsistent(result.state)
  })
})
