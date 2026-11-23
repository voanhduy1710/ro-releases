import { describe, expect, it } from 'vitest'
import { resolveNormalAttack } from '../combat/physical.ts'
import { loadTestData } from '../data/test-data.ts'
import { advance } from '../engine/advance.ts'
import type { Command, CommandResult } from '../engine/command-types.ts'
import { applyCommand } from '../engine/commands.ts'
import { playerFighter } from '../engine/fighter.ts'
import { addCharacter, characterIn, debugGame, farmAt, KNIGHT, pieceOf, play } from '../engine/test-kit.ts'
import { bonusValue, modifierFor } from '../equipment/bonus-set.ts'
import { collectBonuses } from '../equipment/collect.ts'
import { deepFreeze, itemId } from '../fight/test-kit.ts'
import { createRng } from '../rng.ts'
import type { GameState } from '../state/types.ts'
import { tuning } from '../tuning.ts'
import { compatibleCards } from './cards.ts'

const data = loadTestData()
const ANUBIS_CARD = 4138
const id = (aegisName: string): number => itemId(data, aegisName)

/** Gives plain items (cards) by internal name and amount. */
function give(state: GameState, items: Record<string, number>): GameState {
  for (const [name, amount] of Object.entries(items)) state = play(state, data, { kind: 'debugGiveItem', itemId: id(name), amount })
  return state
}

/** A debug game with one fresh piece of `piece` in the storage, plus the cards given. */
function withPiece(piece: string, cards: Record<string, number> = {}, base: GameState = debugGame()): { state: GameState; pieceId: string } {
  const state = give(play(base, data, { kind: 'debugGiveItem', itemId: id(piece) }), cards)
  return { state, pieceId: pieceOf(state, data, piece).id }
}

const slot = (pieceId: string, cardItemId: number): Command => ({ kind: 'slotCard', pieceId, cardItemId })

function run(state: GameState, command: Command): CommandResult {
  const result = applyCommand(deepFreeze(state), data, command)
  if (result.error !== null) throw new Error(`${command.kind} refused: ${result.error.kind}`)
  return result
}

/** The refusal's kind, after checking that the very same state came back. */
function refusal(state: GameState, command: Command): string | undefined {
  const frozen = deepFreeze(state)
  const result = applyCommand(frozen, data, command)
  expect(result.state).toBe(frozen)
  return result.error?.kind
}

describe('slotCard', () => {
  it('puts Anubis Card into a one-slot Guard, and its wearer takes 30% less damage from Angels', () => {
    // The value is stage 2's bonus test (equipment/collect.test.ts) and items.json: bSubRace,RC_Angel,30.
    const { state, pieceId } = withPiece('Guard_', { Anubis_Card: 1 })
    expect(data.item(id('Guard_'))?.slots).toBe(1)
    const result = run(state, slot(pieceId, ANUBIS_CARD))
    expect(result.state.account.storage.pieces[pieceId]?.cards).toEqual([ANUBIS_CARD])
    expect(result.events).toEqual([
      { kind: 'cardSlotted', atMs: state.clockMs, pieceId, itemId: id('Guard_'), cardItemId: ANUBIS_CARD }
    ])

    const { state: withKnight, id: knight } = addCharacter(result.state, data, { ...KNIGHT, gear: ['Tsurugi'] })
    const worn = play(withKnight, data, { kind: 'equip', characterId: knight, pieceId })
    const set = collectBonuses(characterIn(worn, knight), worn, data)
    expect(modifierFor(set, 'damageReductionFromRace', 'Angel')).toBe(30)
    expect(modifierFor(set, 'damageReductionFromRace', 'Demon')).toBe(0)
  })

  it('takes one card from the stack, and removes the stack at 0', () => {
    const two = withPiece('Guard_', { Anubis_Card: 2 })
    expect(run(two.state, slot(two.pieceId, ANUBIS_CARD)).state.account.storage.stacks[ANUBIS_CARD]).toBe(1)
    const one = withPiece('Guard_', { Anubis_Card: 1 })
    const stacks = run(one.state, slot(one.pieceId, ANUBIS_CARD)).state.account.storage.stacks
    expect(Object.hasOwn(stacks, ANUBIS_CARD)).toBe(false)
  })

  it('refuses a shield card in a weapon with wrongSlot, a one- or two-handed one alike', () => {
    const tsurugi = withPiece('Tsurugi', { Anubis_Card: 1 })
    expect(refusal(tsurugi.state, slot(tsurugi.pieceId, ANUBIS_CARD))).toBe('wrongSlot')
    // A two-handed weapon occupies the shield hand too; pc.cpp:5630 still keeps shield cards out of it.
    const slayer = withPiece('Slayer_', { Anubis_Card: 1 })
    expect(refusal(slayer.state, slot(slayer.pieceId, ANUBIS_CARD))).toBe('wrongSlot')
    // And a weapon card does not go into a shield.
    const guard = withPiece('Guard_', { Hydra_Card: 1 })
    expect(refusal(guard.state, slot(guard.pieceId, id('Hydra_Card')))).toBe('wrongSlot')
  })

  it('refuses a second card in the one-slot Guard with noFreeCardSlot, and a piece without slots alike', () => {
    const { state, pieceId } = withPiece('Guard_', { Anubis_Card: 1, Thara_Frog_Card: 1 })
    const carded = run(state, slot(pieceId, ANUBIS_CARD)).state
    expect(refusal(carded, slot(pieceId, id('Thara_Frog_Card')))).toBe('noFreeCardSlot')
    const plain = withPiece('Guard', { Anubis_Card: 1 })
    expect(data.item(id('Guard'))?.slots).toBe(0)
    expect(refusal(plain.state, slot(plain.pieceId, ANUBIS_CARD))).toBe('noFreeCardSlot')
  })

  it('fills a three-slot weapon slot by slot, in order', () => {
    const { state, pieceId } = withPiece('Slayer_', { Hydra_Card: 3, Andre_Card: 1 })
    let after = run(state, slot(pieceId, id('Hydra_Card'))).state
    after = run(after, slot(pieceId, id('Andre_Card'))).state
    after = run(after, slot(pieceId, id('Hydra_Card'))).state
    expect(after.account.storage.pieces[pieceId]?.cards).toEqual([id('Hydra_Card'), id('Andre_Card'), id('Hydra_Card')])
    expect(refusal(after, slot(pieceId, id('Hydra_Card')))).toBe('noFreeCardSlot')
  })

  it('turns on the Poring Card + Mastering Card combo (item-combos.json: +18 FLEE) when the second card goes in', () => {
    let state = give(debugGame(), { Poring_Card: 1, Mastering_Card: 1 })
    const added = addCharacter(state, data, { ...KNIGHT, gear: ['Claymore', 'Cotton_Shirt_', 'Hood_'] })
    state = added.state
    const shirt = pieceOf(state, data, 'Cotton_Shirt_').id
    const hood = pieceOf(state, data, 'Hood_').id
    const flee = (s: GameState): number => bonusValue(collectBonuses(characterIn(s, added.id), s, data), 'flee')
    expect(flee(state)).toBe(0)
    state = run(state, slot(shirt, id('Poring_Card'))).state
    expect(flee(state)).toBe(0)
    state = run(state, slot(hood, id('Mastering_Card'))).state
    expect(flee(state)).toBe(18)
  })

  it('refuses an item that is not a card, or does not exist, with noSuchCard', () => {
    const { state, pieceId } = withPiece('Guard_', { Red_Potion: 3 })
    expect(refusal(state, slot(pieceId, id('Red_Potion')))).toBe('noSuchCard')
    expect(refusal(state, slot(pieceId, 999_999))).toBe('noSuchCard')
  })

  it('refuses a card the storage holds none of with notEnoughInStorage', () => {
    const { state, pieceId } = withPiece('Guard_')
    const frozen = deepFreeze(state)
    const result = applyCommand(frozen, data, slot(pieceId, ANUBIS_CARD))
    expect(result.state).toBe(frozen)
    expect(result.error).toMatchObject({ kind: 'notEnoughInStorage', itemId: ANUBIS_CARD, have: 0 })
  })

  it('refuses an unknown piece with notInStorage, a non-equipment piece with notEquipment, a bad card id as invalid', () => {
    const { state, pieceId } = withPiece('Guard_', { Anubis_Card: 1 })
    expect(refusal(state, slot('i999', ANUBIS_CARD))).toBe('notInStorage')
    expect(refusal(state, slot('toString', ANUBIS_CARD))).toBe('notInStorage')
    expect(refusal(state, { kind: 'slotCard', pieceId, cardItemId: '4138' as unknown as number })).toBe('invalidInput')
    expect(refusal(state, slot(pieceId, 1.5))).toBe('invalidInput')
    // Only equipment becomes a piece, so a piece of a potion can only come from a broken save.
    const storage = state.account.storage
    const odd = { ...state, account: { ...state.account, storage: { ...storage, pieces: { ...storage.pieces, i77: { id: 'i77', itemId: id('Red_Potion'), refine: 0, cards: [] } } } } }
    expect(refusal(odd, slot('i77', ANUBIS_CARD))).toBe('notEquipment')
  })

  it('has no way to take a card out (tuning.cardRemoval is off)', () => {
    expect(tuning.cardRemoval).toBe(false)
    expect(refusal(debugGame(), { kind: 'removeCard' } as unknown as Command)).toBe('unknownCommand')
  })
})

describe('compatibleCards', () => {
  const cards = { Anubis_Card: 1, Thara_Frog_Card: 2, Hydra_Card: 1, Poring_Card: 1, Mastering_Card: 1, Red_Potion: 5 }

  it('lists only the storage cards that fit the piece, lowest id first', () => {
    const { state, pieceId } = withPiece('Guard_', cards)
    const storage = state.account.storage
    const piece = (pid: string) => {
      const found = state.account.storage.pieces[pid]
      if (found === undefined) throw new Error('no piece')
      return found
    }
    expect(compatibleCards(piece(pieceId), storage, data)).toEqual([id('Thara_Frog_Card'), ANUBIS_CARD])
    const more = give(play(state, data, { kind: 'debugGiveItem', itemId: id('Slayer_') }, { kind: 'debugGiveItem', itemId: id('Hood_') }), {})
    expect(compatibleCards(pieceOf(more, data, 'Slayer_'), more.account.storage, data)).toEqual([id('Hydra_Card')])
    expect(compatibleCards(pieceOf(more, data, 'Hood_'), more.account.storage, data)).toEqual([id('Mastering_Card')])
  })

  it('lists nothing for a piece with no free slot', () => {
    const { state, pieceId } = withPiece('Guard_', cards)
    const full = run(state, slot(pieceId, ANUBIS_CARD)).state
    const piece = full.account.storage.pieces[pieceId]
    if (piece === undefined) throw new Error('no piece')
    expect(compatibleCards(piece, full.account.storage, data)).toEqual([])
  })
})

describe('carding a shield worn in a live fight (Review Focus 1)', () => {
  /** A Knight with a sword and a one-slot Guard, in a fight, hurt and low on SP so that a reset to the maximum shows. */
  const hurt = (): GameState => {
    const knight = addCharacter(debugGame(), data, { ...KNIGHT, gear: ['Tsurugi', 'Guard_'] }).state
    let state = farmAt(knight, data, 'in_sphinx4')
    while (state.parties.p1?.encounter == null) state = advance(state, data, 100).state
    const party = state.parties.p1
    const encounter = party?.encounter
    const fighter = encounter?.players[0]
    if (party === undefined || encounter == null || fighter === undefined) throw new Error('no fight')
    expect(fighter.maxHp).toBeGreaterThan(37)
    expect(fighter.maxSp).toBeGreaterThan(3)
    const wounded = { ...fighter, hp: 37, sp: 3 }
    return { ...state, parties: { ...state.parties, p1: { ...party, encounter: { ...encounter, players: [wounded, ...encounter.players.slice(1)] } } } }
  }

  /** The shield card that takes 25% off the hits of monsters of this size (db/pre-re item_db: bSubSize, 25). */
  const SIZE_CARD = { Small: 'Mysteltainn_Card', Medium: 'Tirfing_Card', Large: 'Executioner_Card' } as const

  it('rebuilds the wearer\'s fighter: HP and SP kept, and the next hit taken has the new reduction', () => {
    let state = hurt()
    const monster = state.parties.p1?.encounter?.monsters[0]
    if (monster === undefined) throw new Error('no monster')
    const size = monster.size as keyof typeof SIZE_CARD
    const cardName = SIZE_CARD[size]
    state = give(state, { [cardName]: 1 })
    const guard = pieceOf(state, data, 'Guard_').id
    const before = state.parties.p1?.encounter?.players[0]
    if (before === undefined) throw new Error('no fighter')
    expect(modifierFor(before.bonuses, 'damageReductionFromSize', size)).toBe(0)

    const result = run(state, slot(guard, id(cardName)))
    const after = result.state.parties.p1?.encounter?.players[0]
    if (after === undefined) throw new Error('no fighter')
    expect(after).toMatchObject({ hp: 37, sp: 3 })
    expect(modifierFor(after.bonuses, 'damageReductionFromSize', size)).toBe(25)
    expect(after.bonuses).toEqual(playerFighter(characterIn(result.state, 'c1'), result.state, data).bonuses)

    // The same blow of the same monster, rolled with the same seed, before and after the card.
    let seed = 1
    while (resolveNormalAttack(monster, before, createRng(seed), data).outcome !== 'hit') seed++
    const hitBefore = resolveNormalAttack(monster, before, createRng(seed), data)
    const hitAfter = resolveNormalAttack(monster, after, createRng(seed), data)
    expect(hitAfter.outcome).toBe('hit')
    // 25% off before DEF is taken (and the card's own +1 DEF), so well below the old hit, not an exact quarter off.
    expect(hitAfter.damage).toBeLessThan(Math.ceil(hitBefore.damage * 0.8))
  })
})
