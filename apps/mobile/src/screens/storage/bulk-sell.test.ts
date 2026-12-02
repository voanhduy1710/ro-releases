import { describe, expect, it } from 'vitest'
import { parseMaxEach, pickKeys, plainPiecesOf, planText, sellManyCommand, sellPlan } from './bulk-sell.ts'
import type { StorageRow } from './storage-rows.ts'

const row = (over: Partial<StorageRow> & { key: string }): StorageRow => ({
  itemId: 909,
  name: 'Jellopy',
  baseName: 'Jellopy',
  amount: 1,
  refine: 0,
  cards: [],
  type: 'Etc',
  filter: 'etc',
  sellEach: 3,
  worn: false,
  subtitle: '',
  ...over
})

const jellopy = row({ key: 's:909', amount: 150 })
const fluff = row({ key: 's:914', itemId: 914, amount: 20, sellEach: 4 })
const card = row({ key: 's:4001', itemId: 4001, type: 'Card', filter: 'cards', sellEach: 10 })
const knife = row({ key: 'p:i1', itemId: 1201, pieceId: 'i1', type: 'Weapon', filter: 'equipment', sellEach: 25 })
const refined = row({ key: 'p:i2', itemId: 1201, pieceId: 'i2', refine: 4, type: 'Weapon', filter: 'equipment', sellEach: 25 })
const carded = row({ key: 'p:i3', itemId: 1201, pieceId: 'i3', cards: ['Poring Card'], type: 'Weapon', filter: 'equipment', sellEach: 25 })
const worn = row({ key: 'p:i4', itemId: 1201, pieceId: 'i4', worn: true, type: 'Weapon', filter: 'equipment', sellEach: 25 })
const unsold = row({ key: 's:7000', itemId: 7000, sellEach: 0 })
const all = [jellopy, fluff, card, knife, refined, carded, worn, unsold]
const keys = (rows: StorageRow[]) => new Set(rows.map((one) => one.key))

describe('bulk sell plan', () => {
  it('uses chosen partial quantities and never expands them when a stack grows', () => {
    const selected = new Set([jellopy.key, fluff.key])
    const quantities = { [jellopy.key]: 10, [fluff.key]: 2 }
    const plan = sellPlan([jellopy, fluff], selected, false, quantities)
    expect(plan.stacks).toEqual([{ itemId: 909, amount: 10 }, { itemId: 914, amount: 2 }])
    expect(plan.items).toBe(12)
    expect(plan.zeny).toBe(38)
    expect(sellPlan([{ ...jellopy, amount: 1000 }, fluff], selected, false, quantities)).toEqual(plan)
    expect(sellPlan([jellopy], selected, false, { [jellopy.key]: -1 }).items).toBe(0)
  })
  it('adds up stacks and plain pieces; keeps worn, refined/carded (without the tick) and unbought', () => {
    const plan = sellPlan(all, keys(all), false)
    expect(plan.stacks).toEqual([{ itemId: 909, amount: 150 }, { itemId: 914, amount: 20 }, { itemId: 4001, amount: 1 }])
    expect(plan.pieceIds).toEqual(['i1'])
    expect(plan.items).toBe(172)
    expect(plan.zeny).toBe(150 * 3 + 20 * 4 + 10 + 25)
    expect(plan.skipped).toEqual({ worn: 1, special: 2, notBought: 1 })
    expect(planText(plan)).toBe('Sell 3 stacks and 1 piece of gear (172 items) for 565z? Kept: 1 worn, 2 refined or carded, 1 no NPC buys.')
  })

  it('with the tick the refined and carded pieces go too, never the worn one', () => {
    const plan = sellPlan(all, keys(all), true)
    expect(plan.pieceIds).toEqual(['i1', 'i2', 'i3'])
    expect(plan.skipped).toEqual({ worn: 1, special: 0, notBought: 1 })
    expect(sellManyCommand(plan, true)).toEqual({ kind: 'sellMany', stacks: plan.stacks, pieceIds: ['i1', 'i2', 'i3'], refinedOrCarded: true })
  })

  it('only what is selected; nothing selected is no command', () => {
    const plan = sellPlan(all, new Set(['s:914']), false)
    expect(sellManyCommand(plan, false)).toEqual({ kind: 'sellMany', stacks: [{ itemId: 914, amount: 20 }], pieceIds: [] })
    expect(sellManyCommand(sellPlan(all, new Set(), false), false)).toBeNull()
    expect(sellManyCommand(sellPlan(all, new Set(['p:i4']), true), true)).toBeNull()
  })

  it('select all, or all up to a price each (e.g. cards below a price)', () => {
    expect(pickKeys(all, null, false)).toEqual(['s:909', 's:914', 's:4001', 'p:i1'])
    expect(pickKeys(all, 3, false)).toEqual(['s:909'])
    expect(pickKeys([card, row({ key: 's:4002', itemId: 4002, type: 'Card', filter: 'cards', sellEach: 500 })], 100, false)).toEqual(['s:4001'])
    expect(pickKeys(all, null, true)).toEqual(['s:909', 's:914', 's:4001', 'p:i1', 'p:i2', 'p:i3'])
  })

  it('reads the price box', () => {
    expect(parseMaxEach('')).toBeNull()
    expect(parseMaxEach(' 1,000z ')).toBe(1000)
    expect(parseMaxEach('0')).toBe(0)
    expect(parseMaxEach('-5')).toBeUndefined()
    expect(parseMaxEach('ten')).toBeUndefined()
  })

  it('"sell all of this item" for gear takes only plain, unworn pieces of that item', () => {
    const pieces = {
      i1: { id: 'i1', itemId: 1201, refine: 0, cards: [] },
      i2: { id: 'i2', itemId: 1201, refine: 4, cards: [] },
      i3: { id: 'i3', itemId: 1201, refine: 0, cards: [4001] },
      i4: { id: 'i4', itemId: 1201, refine: 0, cards: [] },
      i5: { id: 'i5', itemId: 1201, refine: 0, cards: [] },
      i6: { id: 'i6', itemId: 1101, refine: 0, cards: [] }
    }
    expect(plainPiecesOf(pieces, 1201, new Set(['i4']))).toEqual(['i1', 'i5'])
  })
})
