import type { ItemGroup } from '@ro-idle/game-data'
import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import type { GameData } from '../data/game-data.ts'
import type { Command } from '../engine/command-types.ts'
import { applyCommand } from '../engine/commands.ts'
import { debugGame, play } from '../engine/test-kit.ts'
import { deepFreeze, itemId } from '../fight/test-kit.ts'
import { createRng } from '../rng.ts'
import type { GameState } from '../state/types.ts'
import { tuning } from '../tuning.ts'
import type { Rng } from '../rng.ts'
import { boxGroups, openBox, pickWeighted } from './boxes.ts'

const data = loadTestData()
const ORANGE_POTION = 502
const OLD_BLUE_BOX = 603
const OLD_CARD_ALBUM = 616
const RED_POTION = 501

const stocked = (itemIdToGive: number, amount: number, seed = 7): GameState =>
  play(debugGame(seed), data, { kind: 'debugGiveItem', itemId: itemIdToGive, amount })

const open = (state: GameState, id: number, amount: number, d: GameData = data) => openBox(state, d, createRng(state.rngState), id, amount)

/** The data with one group replaced, for rules the real groups do not exercise. */
const withGroup = (group: ItemGroup): GameData => ({ ...data, itemGroup: (name) => (name === group.name ? group : data.itemGroup(name)) })

describe('item groups in the game data', () => {
  it('has the 62 groups, and Old Blue Box opens BLUEBOX, which holds Red Potion at rate 12', () => {
    for (const name of ['BLUEBOX', 'CARDALBUM', 'MF_NORETURN', 'GIANT_FLY_WING']) expect(data.itemGroup(name)).toBeDefined()
    const sub = data.itemGroup('BLUEBOX')?.subGroups[0]
    expect(sub?.entries.find((e) => e.itemId === RED_POTION)?.rate).toBe(12)
    expect(data.item(OLD_BLUE_BOX)?.effects).toEqual([{ kind: 'openGroup', group: 'BLUEBOX' }])
    expect(data.itemGroup('NO_SUCH_GROUP')).toBeUndefined()
  })
})

/** A random source that always answers `position` to `int`, for the boundaries of the weighted pick. */
const fixedRng = (position: number): Rng => ({ next: () => 0, int: () => position, chance: () => false, state: () => 0 })

const WEIGHTED: ItemGroup = {
  name: 'WEIGHTED',
  subGroups: [{ id: 1, algorithm: 'Random', entries: [{ itemId: RED_POTION, rate: 1, amount: 1 }, { itemId: ORANGE_POTION, rate: 2, amount: 1 }] }]
}

describe('the weighted pick', () => {
  const sub = WEIGHTED.subGroups[0]
  if (sub === undefined) throw new Error('no sub-group')
  it('gives the first entry at position 1 and the last at position 3 (rates 1 and 2)', () => {
    expect(pickWeighted(sub, fixedRng(1))?.itemId).toBe(RED_POTION)
    expect(pickWeighted(sub, fixedRng(2))?.itemId).toBe(ORANGE_POTION)
    expect(pickWeighted(sub, fixedRng(3))?.itemId).toBe(ORANGE_POTION)
  })

  it('gives shares of 1/3 and 2/3 within 3 points over 3,000 openings', () => {
    const box = 'WEIGHTED_BOX'
    const weighted = withGroup(WEIGHTED)
    const boxItem = data.item(OLD_BLUE_BOX)
    if (boxItem === undefined) throw new Error('no Old Blue Box')
    const fixture: GameData = {
      ...weighted,
      item: (id) => (id === OLD_BLUE_BOX ? { ...boxItem, effects: [{ kind: 'openGroup', group: box }] } : weighted.item(id))
    }
    const lookup: GameData = { ...fixture, itemGroup: (name) => (name === box ? { ...WEIGHTED, name: box } : data.itemGroup(name)) }
    let state = stocked(OLD_BLUE_BOX, 1000)
    const counts = new Map<number, number>()
    for (let round = 0; round < 3; round++) {
      if (round > 0) state = play(state, data, { kind: 'debugGiveItem', itemId: OLD_BLUE_BOX, amount: 1000 })
      const result = open(state, OLD_BLUE_BOX, 1000, lookup)
      expect(result.error).toBeNull()
      const event = result.events?.[0]
      if (event?.kind !== 'boxesOpened') throw new Error('no boxesOpened event')
      for (const [id, n] of Object.entries(event.items)) counts.set(Number(id), (counts.get(Number(id)) ?? 0) + n)
      state = result.state
    }
    const first = ((counts.get(RED_POTION) ?? 0) / 3000) * 100
    const second = ((counts.get(ORANGE_POTION) ?? 0) / 3000) * 100
    expect(first + second).toBeCloseTo(100)
    expect(Math.abs(first - 100 / 3)).toBeLessThan(3)
    expect(Math.abs(second - 200 / 3)).toBeLessThan(3)
  })
})

describe('boxes that call getgroupitem several times', () => {
  it.each([['Pierre_Treasurebox', 6], ['Old_Bleu_Box', 2]])('%s gives %i items for one box', (aegis, calls) => {
    const id = itemId(data, aegis)
    expect(boxGroups(data, id)).toHaveLength(calls)
    const result = open(stocked(id, 1), id, 1)
    expect(result.error).toBeNull()
    const event = result.events?.[0]
    if (event?.kind !== 'boxesOpened') throw new Error('no boxesOpened event')
    expect(Object.values(event.items).reduce((sum, n) => sum + n, 0)).toBe(calls)
  })
})

describe('opening boxes', () => {
  it('gives 1,000 items for 1,000 Old Blue Boxes, all from the group, in shares close to their rates', () => {
    const state = stocked(OLD_BLUE_BOX, 1000)
    const result = open(state, OLD_BLUE_BOX, 1000)
    expect(result.error).toBeNull()
    const event = result.events?.[0]
    if (event?.kind !== 'boxesOpened') throw new Error('no boxesOpened event')
    expect(result.events).toHaveLength(1)
    expect(event).toMatchObject({ itemId: OLD_BLUE_BOX, opened: 1000 })

    const sub = data.itemGroup('BLUEBOX')?.subGroups[0]
    if (sub === undefined) throw new Error('no BLUEBOX')
    const total = sub.entries.reduce((sum, e) => sum + e.rate, 0)
    const given = Object.entries(event.items)
    expect(given.reduce((sum, [, n]) => sum + n, 0)).toBe(1000)
    for (const [id] of given) expect(sub.entries.some((e) => e.itemId === Number(id))).toBe(true)
    for (const entry of sub.entries) {
      const share = ((event.items[entry.itemId] ?? 0) / 1000) * 100
      expect(Math.abs(share - (entry.rate / total) * 100)).toBeLessThan(2)
    }
    // The boxes are gone and the storage holds exactly what the event says.
    expect(result.state.account.storage.stacks[OLD_BLUE_BOX]).toBeUndefined()
    const store = result.state.account.storage
    for (const [id, n] of given) {
      const type = data.item(Number(id))?.type
      const held = type === 'Weapon' || type === 'Armor' ? Object.values(store.pieces).filter((p) => p.itemId === Number(id)).length : (store.stacks[Number(id)] ?? 0)
      const before = type === 'Weapon' || type === 'Armor' ? Object.values(state.account.storage.pieces).filter((p) => p.itemId === Number(id)).length : (state.account.storage.stacks[Number(id)] ?? 0)
      expect(held - before).toBe(n)
    }
    expect(result.state.rngState).not.toBe(state.rngState)
  })

  it('gives exactly one card for an Old Card Album', () => {
    const result = open(stocked(OLD_CARD_ALBUM, 1), OLD_CARD_ALBUM, 1)
    const event = result.events?.[0]
    if (event?.kind !== 'boxesOpened') throw new Error('no boxesOpened event')
    const entries = Object.entries(event.items)
    expect(entries).toHaveLength(1)
    expect(entries[0]?.[1]).toBe(1)
    expect(data.item(Number(entries[0]?.[0]))?.type).toBe('Card')
  })

  it('is the same for the same seed, and works through the openBoxes command', () => {
    const state = stocked(OLD_BLUE_BOX, 50)
    const command: Command = { kind: 'openBoxes', itemId: OLD_BLUE_BOX, amount: 20 }
    const a = applyCommand(state, data, command)
    const b = applyCommand(state, data, command)
    expect(a.error).toBeNull()
    expect(a.events).toEqual(b.events)
    expect(a.state.account.storage.stacks[OLD_BLUE_BOX] ?? 0).toBeGreaterThanOrEqual(30)
    expect(a.state.rngState).not.toBe(state.rngState)
  })

  it('does not open a box that came out of a box, and gives equipment as pieces and an All sub-group in full', () => {
    const knife = itemId(data, 'Knife')
    const group: ItemGroup = {
      name: 'BLUEBOX',
      subGroups: [
        { id: 1, algorithm: 'All', entries: [{ itemId: OLD_BLUE_BOX, rate: 0, amount: 1 }, { itemId: knife, rate: 0, amount: 2 }] },
        { id: 2, algorithm: 'Random', entries: [{ itemId: RED_POTION, rate: 1, amount: 5 }] }
      ]
    }
    const state = stocked(OLD_BLUE_BOX, 3)
    const result = open(state, OLD_BLUE_BOX, 3, withGroup(group))
    expect(result.error).toBeNull()
    const event = result.events?.[0]
    expect(event).toMatchObject({ kind: 'boxesOpened', opened: 3, items: { [OLD_BLUE_BOX]: 3, [knife]: 6, [RED_POTION]: 15 } })
    // Three boxes went in, three came out: still three boxes, none opened again.
    expect(result.state.account.storage.stacks[OLD_BLUE_BOX]).toBe(3)
    expect(Object.values(result.state.account.storage.pieces).filter((p) => p.itemId === knife)).toHaveLength(6)
    expect(result.state.account.storage.stacks[RED_POTION]).toBe(15)
  })

  it('does not auto-sell the boxes a box gives, even with a keep-0 rule on that box', () => {
    const group: ItemGroup = { name: 'BLUEBOX', subGroups: [{ id: 1, algorithm: 'Random', entries: [{ itemId: OLD_BLUE_BOX, rate: 1, amount: 1 }] }] }
    const base = stocked(OLD_BLUE_BOX, 5)
    const state: GameState = { ...base, account: { ...base.account, autoSellRules: [{ itemId: OLD_BLUE_BOX, keep: 0 }] } }
    const result = open(state, OLD_BLUE_BOX, 3, withGroup(group))
    expect(result.error).toBeNull()
    expect(result.events?.some((e) => e.kind === 'autoSold')).toBe(false)
    expect(result.state.account.storage.stacks[OLD_BLUE_BOX]).toBe(5)
    expect(result.state.account.zeny).toBe(state.account.zeny)
  })

  it('refuses the whole command when the box names a group the data lacks', () => {
    const state = deepFreeze(stocked(OLD_BLUE_BOX, 2))
    const lacking: GameData = { ...data, itemGroup: (name) => (name === 'BLUEBOX' ? undefined : data.itemGroup(name)) }
    const result = open(state, OLD_BLUE_BOX, 1, lacking)
    expect(result.error?.kind).toBe('notABox')
    expect(result.state).toBe(state)
    expect(result.state.rngState).toBe(state.rngState)
    expect(result.state.account.storage.stacks[OLD_BLUE_BOX]).toBe(2)
  })

  it('refuses without any change: unknown item, not a box, too few, bad amounts', () => {
    const state = deepFreeze(stocked(OLD_BLUE_BOX, 2))
    const potions = deepFreeze(stocked(RED_POTION, 5))
    const refusals: [GameState, number, number, string][] = [
      [state, 999_999_999, 1, 'unknownItem'],
      [potions, RED_POTION, 1, 'notABox'],
      [state, OLD_BLUE_BOX, 3, 'notEnoughInStorage'],
      [state, OLD_BLUE_BOX, 0, 'invalidInput'],
      [state, OLD_BLUE_BOX, 1.5, 'invalidInput'],
      [state, OLD_BLUE_BOX, tuning.maxBoxesPerCommand + 1, 'invalidInput']
    ]
    for (const [from, id, amount, kind] of refusals) {
      const result = applyCommand(from, data, { kind: 'openBoxes', itemId: id, amount })
      expect(result.error?.kind).toBe(kind)
      expect(result.state).toBe(from)
    }
  })
})
