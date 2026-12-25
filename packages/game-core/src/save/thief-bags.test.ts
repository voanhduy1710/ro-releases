import { loadDataFile } from '@ro-idle/game-data/node'
import { describe, expect, it } from 'vitest'
import { applyCommand } from '../engine/commands.ts'
import { addCharacter, debugGame, farmAt, pieceOf, play, skillId } from '../engine/test-kit.ts'
import { itemId } from '../fight/test-kit.ts'
import { loadTestData } from '../data/test-data.ts'
import { computeDerived } from '../derive/derived.ts'
import { weightState } from '../derive/weight.ts'
import { advance } from '../engine/advance.ts'
import { isUsableItem } from '../items/consumables.ts'
import { createRng } from '../rng.ts'
import type { Character, GameState, SkillRule } from '../state/types.ts'
import { shapeProblem as releasedProblem } from './released-save-check.js'
import { parseSave, serializeSave } from './serialize.ts'

/**
 * Up to 0.3.0 Steal put what it took into the thief's own bag, junk and gear included, until the thief was too heavy to
 * fight well; gear in there could not even be taken out by hand. A save with such a bag is freed when it is loaded.
 */
const data = loadTestData()
const id = (name: string): number => itemId(data, name)

/** The game with these items in the character's bag, as an old version left them there. */
function withBag(state: GameState, characterId: string, bag: Record<number, number>): GameState {
  const character = state.characters[characterId]!
  return { ...state, characters: { ...state.characters, [characterId]: { ...character, carried: { ...character.carried, ...bag } } } }
}
function load(state: GameState): { state: GameState; repairs: string[] } {
  const result = parseSave(serializeSave(state), undefined, data)
  if ('error' in result) throw new Error(`${result.error}: ${result.detail}`)
  return { state: result.state, repairs: result.repairs ?? [] }
}
/** Every item of the account, wherever it lies: how many of each, bag and storage together. */
function owned(state: GameState): Record<number, number> {
  const all: Record<number, number> = {}
  const add = (itemId: number, amount: number): void => void (all[itemId] = (all[itemId] ?? 0) + amount)
  for (const [itemId, amount] of Object.entries(state.account.storage.stacks)) add(Number(itemId), amount)
  for (const piece of Object.values(state.account.storage.pieces)) add(piece.itemId, 1)
  for (const character of Object.values(state.characters)) for (const [itemId, amount] of Object.entries(character.carried)) add(Number(itemId), amount)
  return all
}
const thief = (state = debugGame(), more: Partial<Parameters<typeof addCharacter>[2]> = {}) => addCharacter(state, data, { job: 'Thief', baseLevel: 45, jobLevel: 40, ...more })

describe('a thief whose bag an old version filled', () => {
  it('gets free: junk, cards and gear lie in the storage, nothing is lost or sold', () => {
    const made = thief()
    const before = withBag(
      play(made.state, data, { kind: 'setAutoSellRules', rules: [{ itemId: id('Jellopy'), keep: 0 }] }),
      made.id,
      { [id('Jellopy')]: 1_200, [id('Poring_Card')]: 2, [id('Knife')]: 3, [id('Red_Potion')]: 7 }
    )
    const { state, repairs } = load(before)
    expect(state.characters[made.id]!.carried).toEqual({ [id('Red_Potion')]: 7 })
    expect(state.account.storage.stacks[id('Jellopy')]).toBe(1_200)
    expect(state.account.storage.stacks[id('Poring_Card')]).toBe(2)
    expect(Object.values(state.account.storage.pieces).filter((piece) => before.account.storage.pieces[piece.id] === undefined)).toMatchObject([
      { itemId: id('Knife'), refine: 0, cards: [] },
      { itemId: id('Knife'), refine: 0, cards: [] },
      { itemId: id('Knife'), refine: 0, cards: [] }
    ])
    expect(state.account.zeny).toBe(before.account.zeny)
    expect(owned(state)).toEqual(owned(before))
    expect(repairs).toEqual(['Moved 1205 stolen items out of the bag of Tester into the storage'])
  })

  it('is no longer too heavy to rest', () => {
    const made = thief()
    const limit = computeDerived(made.state.characters[made.id]!, made.state, data).weightLimit
    const heavy = withBag(made.state, made.id, { [id('Jellopy')]: Math.ceil(limit / data.item(id('Jellopy'))!.weight) })
    expect(weightState(computeDerived(heavy.characters[made.id]!, heavy, data))).not.toBe('ok')
    const { state } = load(heavy)
    expect(weightState(computeDerived(state.characters[made.id]!, state, data))).toBe('ok')
  })

  it('loading once more changes nothing, and 0.3.0 can read what is saved then', () => {
    const made = thief()
    const first = load(withBag(made.state, made.id, { [id('Jellopy')]: 5, [id('Knife')]: 1 })).state
    expect(load(first)).toEqual({ state: first, repairs: [] })
    expect(releasedProblem(JSON.parse(JSON.stringify(first)))).toBeNull()
  })

  it('without the game data nothing is moved: gear and junk cannot be told apart then', () => {
    const made = thief()
    const before = withBag(made.state, made.id, { [id('Jellopy')]: 5 })
    expect(parseSave(serializeSave(before))).toEqual({ state: before })
  })

  it('a party that is fighting goes on, and its numbers for time away are measured again', () => {
    const made = thief(debugGame(4), { stats: { str: 50, agi: 40 }, gear: ['Main_Gauche'] })
    const away = advance(farmAt(made.state, data, 'prt_fild08'), data, 2 * 3_600_000, []).state
    const old = withBag(away, made.id, { [id('Jellopy')]: 3_000 })
    expect(old.parties.p1!.background!.rates).not.toBeNull()
    const { state } = load(old)
    expect(state.parties.p1!.background?.rates ?? null).toBeNull()
    const later = advance(state, data, 3_600_000, []).state
    expect(load(later).state).toEqual(later)
  })
})

describe('what stays in the bag', () => {
  it('everything that heals, and ammunition', () => {
    const made = thief()
    const bag = { [id('Red_Potion')]: 3, [id('Yggdrasilberry')]: 1, [id('Arrow')]: 50 }
    const before = withBag(made.state, made.id, bag)
    expect(load(before)).toEqual({ state: before, repairs: [] })
  })

  it('what the restock list names, also with the amount 0', () => {
    const made = thief()
    const listed = play(made.state, data, { kind: 'setRestock', characterId: made.id, rules: [{ itemId: id('Jellopy'), amount: 0 }] })
    const before = withBag(listed, made.id, { [id('Jellopy')]: 9 })
    expect(load(before).state).toEqual(before)
  })

  it('what an item rule names, also one that is switched off or belongs to a saved set', () => {
    const made = thief()
    const rule = (ruleId: string, name: string, enabled?: boolean): SkillRule => ({ id: ruleId, when: { kind: 'always' }, then: { kind: 'item', itemId: id(name) }, ...(enabled === undefined ? {} : { enabled }) })
    const character = made.state.characters[made.id]!
    const ruled: Character = { ...character, skillRules: [rule('a', 'Jellopy', false)], loadouts: [{ name: 'set', equipment: {}, ammo: null, rules: [rule('b', 'Fluff')] }] }
    const before = withBag({ ...made.state, characters: { ...made.state.characters, [made.id]: ruled } }, made.id, { [id('Jellopy')]: 9, [id('Fluff')]: 4 })
    expect(load(before).state).toEqual(before)
  })

  it('what a skill of its job, a learned one or a copied one uses up', () => {
    // Assassin Cross: Poison Bottle and Venom Knife; Assassin tree: Red Gemstone (Venom Dust); a learned Magnus: Blue Gemstone.
    const made = thief(debugGame(), { job: 'Assassin_Cross', baseLevel: 90, jobLevel: 60, skills: { PR_SANCTUARY: 1 } })
    const character: Character = { ...made.state.characters[made.id]!, copiedSkill: { skillId: skillId(data, 'AM_DEMONSTRATION'), level: 1 } }
    const bag = { [id('Red_Gemstone')]: 2, [id('Blue_Gemstone')]: 3, [id('Fire_Bottle')]: 4, [id('Poison_Bottle')]: 1 }
    const before = withBag({ ...made.state, characters: { ...made.state.characters, [made.id]: character } }, made.id, { ...bag, [id('Jellopy')]: 1 })
    expect(load(before).state.characters[made.id]!.carried).toEqual(bag)
  })

  it('but not stones: Throw Stone uses none in this version', () => {
    const made = thief(debugGame(), { skills: { TF_THROWSTONE: 1 } })
    const { state } = load(withBag(made.state, made.id, { [id('Stone')]: 300 }))
    expect(state.characters[made.id]!.carried).toEqual({})
    expect(state.account.storage.stacks[id('Stone')]).toBe(300)
  })

  it('the food of the pet that is out', () => {
    const made = thief()
    const pet = { id: 'pet1', mobId: 1002, name: 'Poring', intimacy: 500, hunger: 80, accessory: false, nextHungerAtMs: 60_000, upkeepStopped: null }
    const food = data.pet(1002)!.foodItemId!
    const character: Character = { ...made.state.characters[made.id]!, petId: 'pet1' }
    const owned = { ...made.state, account: { ...made.state.account, pets: { pet1: pet } }, characters: { ...made.state.characters, [made.id]: character } } as unknown as GameState
    const before = withBag(owned, made.id, { [food]: 6 })
    expect(load(before).state.characters[made.id]!.carried).toEqual({ [food]: 6 })
  })

  it('the bag of a character that cannot steal, whatever is in it', () => {
    const made = thief(debugGame(), { job: 'Merchant' })
    const before = withBag(made.state, made.id, { [id('Jellopy')]: 9 })
    expect(load(before)).toEqual({ state: before, repairs: [] })
  })

  it('an amount of gear that no thief can have stolen, instead of making that many pieces', () => {
    const made = thief()
    const before = withBag(made.state, made.id, { [id('Knife')]: 1_000_000_000 })
    expect(load(before).state).toEqual(before)
  })
})

it('a saved gear set still finds its refined and carded pieces after the bag got free', () => {
  const made = thief(debugGame(), { gear: ['Main_Gauche'] })
  const worn = pieceOf(made.state, data, 'Main_Gauche')
  const better = { ...worn, refine: 7, cards: [id('Drops_Card')] }
  let before: GameState = { ...made.state, account: { ...made.state.account, storage: { ...made.state.account.storage, pieces: { ...made.state.account.storage.pieces, [worn.id]: better } } } }
  before = play(before, data, { kind: 'saveLoadout', characterId: made.id, name: 'Fight' }, { kind: 'unequip', characterId: made.id, slot: 'rightHand' })
  before = withBag(before, made.id, { [id('Main_Gauche')]: 2, [id('Jellopy')]: 4 })
  const { state } = load(before)
  expect(state.characters[made.id]!.carried).toEqual({})
  expect(state.account.storage.pieces[worn.id]).toEqual(better)
  const dressed = applyCommand(state, data, { kind: 'applyLoadout', characterId: made.id, name: 'Fight' })
  expect(dressed.notices ?? []).toEqual([])
  expect(dressed.state.characters[made.id]!.equipment.rightHand).toBe(worn.id)
})

it('over 150 made-up saves: items and zeny of bag and storage together stay the same, and only things of no use move', () => {
  const rng = createRng(33)
  const jobs = ['Thief', 'Assassin', 'Rogue', 'Assassin_Cross', 'Stalker', 'Super_Novice', 'Merchant', 'Alchemist', 'Thief_High']
  const items = loadDataFile('items.json')
  let moved = 0
  for (let n = 0; n < 150; n++) {
    let state = debugGame(n + 1)
    const ids: string[] = []
    for (let k = rng.int(1, 3); k > 0; k--) {
      const made = addCharacter(state, data, { name: `T${k}`, job: jobs[rng.int(0, jobs.length - 1)]!, baseLevel: 60, jobLevel: 40 })
      state = made.state
      ids.push(made.id)
    }
    for (const characterId of ids) {
      const bag: Record<number, number> = {}
      for (let k = rng.int(0, 25); k > 0; k--) bag[items[rng.int(0, items.length - 1)]!.id] = rng.int(1, 40)
      state = withBag(state, characterId, bag)
    }
    const after = load(state).state
    expect(owned(after)).toEqual(owned(state))
    expect(after.account.zeny).toBe(state.account.zeny)
    expect(releasedProblem(JSON.parse(JSON.stringify(after)))).toBeNull()
    expect(load(after)).toEqual({ state: after, repairs: [] })
    for (const characterId of ids) {
      const left = after.characters[characterId]!.carried
      for (const [itemId, amount] of Object.entries(state.characters[characterId]!.carried)) {
        if (left[Number(itemId)] === amount) continue
        expect(left[Number(itemId)]).toBeUndefined()
        const item = data.item(Number(itemId))!
        expect(isUsableItem(item) || item.type === 'Ammo').toBe(false)
        moved += amount
      }
      expect(Object.keys(left).every((itemId) => state.characters[characterId]!.carried[Number(itemId)] === left[Number(itemId)])).toBe(true)
    }
  }
  expect(moved).toBeGreaterThan(1_000)
})
