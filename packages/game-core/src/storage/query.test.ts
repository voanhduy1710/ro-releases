import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { createNewGame } from '../engine/new-game.ts'
import type { Character, EquipmentPiece, Storage } from '../state/types.ts'
import { queryStorage } from './query.ts'
import type { StorageQuery } from './query.ts'

const data = loadTestData()
/** Wall-clock checks run only in `pnpm bench` (serial, vitest.bench.config.ts); the parallel suite skips them. */
const BENCH = process.env.RO_IDLE_BENCH === '1'

const id = (aegis: string): number => {
  const item = [...Array(30000).keys()].map((n) => data.item(n)).find((entry) => entry?.aegisName === aegis)
  if (item === undefined) throw new Error(`missing ${aegis}`)
  return item.id
}

const ask = (changes: Partial<StorageQuery> = {}): StorageQuery => ({
  text: '',
  types: null,
  slot: null,
  onlyUnique: false,
  sort: 'name',
  descending: false,
  ...changes
})

const KNIFE = 1201
const JELLOPY = 909
const PORING_CARD = 4001

describe('queryStorage', () => {
  const storage: Storage = {
    stacks: { [JELLOPY]: 150, [PORING_CARD]: 2, 501: 40 },
    pieces: {
      i1: { id: 'i1', itemId: KNIFE, refine: 0, cards: [] },
      i2: { id: 'i2', itemId: KNIFE, refine: 4, cards: [PORING_CARD] },
      i3: { id: 'i3', itemId: 2301, refine: 0, cards: [] }
    }
  }
  const characters = { c1: { id: 'c1', equipment: { rightHand: 'i1' } } as unknown as Character }

  it('finds by item name in any letter case', () => {
    const lower = queryStorage(storage, data, ask({ text: 'knife' }), characters)
    const upper = queryStorage(storage, data, ask({ text: 'KNIFE' }), characters)
    expect(lower).toEqual(upper)
    // Two Knives (the +4 one first), plus the Poring Card is not a match by name.
    expect(lower.map((row) => (row.kind === 'piece' ? row.piece.id : 'stack'))).toEqual(['i2', 'i1'])
  })

  it('finds a piece by the name of a card in it', () => {
    const rows = queryStorage(storage, data, ask({ text: 'poring' }), characters)
    const pieces = rows.filter((row) => row.kind === 'piece').map((row) => (row.kind === 'piece' ? row.piece.id : ''))
    expect(pieces).toEqual(['i2'])
    expect(rows.some((row) => row.kind === 'stack' && row.itemId === PORING_CARD)).toBe(true)
  })

  it('filters by type', () => {
    const rows = queryStorage(storage, data, ask({ types: ['Card'] }), characters)
    expect(rows).toEqual([{ kind: 'stack', itemId: PORING_CARD, amount: 2 }])
  })

  it('shows only unique pieces when asked', () => {
    const rows = queryStorage(storage, data, ask({ onlyUnique: true }), characters)
    expect(rows.every((row) => row.kind === 'piece')).toBe(true)
    expect(rows).toHaveLength(3)
  })

  it('sets wornBy for worn pieces only', () => {
    const rows = queryStorage(storage, data, ask({ onlyUnique: true, sort: 'id' }), characters)
    expect(rows.map((row) => (row.kind === 'piece' ? [row.piece.id, row.wornBy] : null))).toEqual([
      ['i1', 'c1'],
      ['i2', null],
      ['i3', null]
    ])
  })

  it('sorts by amount, descending', () => {
    const rows = queryStorage(storage, data, ask({ types: ['Etc', 'Healing', 'Card'], sort: 'amount', descending: true }))
    expect(rows.map((row) => (row.kind === 'stack' ? row.amount : 0))).toEqual([150, 40, 2])
  })

  const names = (rows: ReturnType<typeof queryStorage>) => rows.map((row) => (row.kind === 'piece' ? row.piece.id : `s${row.itemId}`))

  it('sorts by value (sell price), ties by item id, and reverses', () => {
    const sell = (itemId: number) => data.item(itemId)?.sell ?? 0
    expect(sell(JELLOPY)).not.toBe(sell(501))
    const rows = queryStorage({ stacks: { [JELLOPY]: 1, 501: 1, [PORING_CARD]: 1 }, pieces: {} }, data, ask({ sort: 'value' }))
    const values = rows.map((row) => sell(row.kind === 'stack' ? row.itemId : 0))
    expect(values).toEqual([...values].sort((a, b) => a - b))
    const down = queryStorage({ stacks: { [JELLOPY]: 1, 501: 1, [PORING_CARD]: 1 }, pieces: {} }, data, ask({ sort: 'value', descending: true }))
    expect(down.map((row) => sell(row.kind === 'stack' ? row.itemId : 0))).toEqual([...values].reverse())
  })

  it('sorts by type, then item id', () => {
    const rows = queryStorage({ stacks: { [PORING_CARD]: 1, [JELLOPY]: 1, 501: 1 }, pieces: {} }, data, ask({ sort: 'type' }))
    const types = rows.map((row) => (row.kind === 'stack' ? data.item(row.itemId)?.type : ''))
    expect(types).toEqual([...types].sort())
    expect(new Set(types).size).toBe(3)
  })

  it('sorts by item id, then piece number (numeric: i2 before i10)', () => {
    const pieces: Storage['pieces'] = {
      i10: { id: 'i10', itemId: KNIFE, refine: 0, cards: [] },
      i2: { id: 'i2', itemId: KNIFE, refine: 0, cards: [] },
      i3: { id: 'i3', itemId: 1101, refine: 0, cards: [] }
    }
    const rows = queryStorage({ stacks: { [JELLOPY]: 1 }, pieces }, data, ask({ sort: 'id' }))
    expect(names(rows)).toEqual(['s909', 'i3', 'i2', 'i10'])
  })

  it('filters by the slot an item is worn in', () => {
    const knifeSlots = data.item(KNIFE)?.slotsWorn ?? []
    expect(knifeSlots.length).toBeGreaterThan(0)
    const slot = knifeSlots[0] as NonNullable<StorageQuery['slot']>
    const rows = queryStorage(storage, data, ask({ slot, onlyUnique: true }), characters)
    expect(names(rows)).toContain('i1')
    for (const row of rows) expect(row.kind === 'piece' && data.item(row.piece.itemId)?.slotsWorn.includes(slot)).toBe(true)
    expect(queryStorage(storage, data, ask({ slot }), characters).some((row) => row.kind === 'stack' && row.itemId === JELLOPY)).toBe(false)
  })

  it('breaks ties by name, then item id, then piece number, the same way ascending and descending', () => {
    const tied: Storage = {
      stacks: { 910: 5, 909: 5, 501: 5 },
      pieces: {
        i7: { id: 'i7', itemId: KNIFE, refine: 0, cards: [] },
        i4: { id: 'i4', itemId: KNIFE, refine: 0, cards: [] }
      }
    }
    expect([910, 909, 501].map((itemId) => data.item(itemId)?.name)).toEqual(['Garlet', 'Jellopy', 'Red Potion'])
    // Pieces have amount 1, stacks 5; within one amount: by name, then piece number.
    expect(names(queryStorage(tied, data, ask({ sort: 'amount' })))).toEqual(['i4', 'i7', 's910', 's909', 's501'])
    // Descending turns the amount round, not the ties.
    expect(names(queryStorage(tied, data, ask({ sort: 'amount', descending: true })))).toEqual(['s910', 's909', 's501', 'i4', 'i7'])
  })

  it('sorts by type with ties by name, item id last', () => {
    const rows = queryStorage({ stacks: { 910: 1, 909: 1, 501: 1, 502: 1 }, pieces: {} }, data, ask({ sort: 'type' }))
    // 501/502 are Healing (Red Potion, Orange Potion), 909/910 Etc (Jellopy, Garlet).
    expect(names(rows)).toEqual(['s910', 's909', 's502', 's501'])
  })

  it('sorts same-name pieces by refine, highest first, then piece number', () => {
    const pieces: Storage['pieces'] = {
      i1: { id: 'i1', itemId: KNIFE, refine: 0, cards: [] },
      i2: { id: 'i2', itemId: KNIFE, refine: 7, cards: [] },
      i3: { id: 'i3', itemId: KNIFE, refine: 4, cards: [] },
      i4: { id: 'i4', itemId: KNIFE, refine: 7, cards: [] }
    }
    expect(names(queryStorage({ stacks: {}, pieces }, data, ask({ sort: 'name' })))).toEqual(['i2', 'i4', 'i3', 'i1'])
  })

  it('keeps only pieces with the asked refine or number of card slots', () => {
    expect(names(queryStorage(storage, data, ask({ refine: 4 }), characters))).toEqual(['i2'])
    const knifeSlots = data.item(KNIFE)?.slots ?? -1
    const slotted = names(queryStorage(storage, data, ask({ slots: knifeSlots }), characters))
    expect(slotted).toContain('i1')
    expect(slotted).toContain('i2')
    expect(slotted.every((name) => name.startsWith('i'))).toBe(true)
    expect(names(queryStorage(storage, data, ask({ refine: 4, text: 'knife' }), characters))).toEqual(['i2'])
  })

  it('knows the Poring Card id used above', () => {
    expect(data.item(PORING_CARD)?.name).toBe('Poring Card')
    expect(id('Knife')).toBe(KNIFE)
  })
})

describe('queryStorage on a very large storage', () => {
  it('finds "knife" in 5,000 stacks and 50,000 pieces, sorted by name, quickly', () => {
    const stacks: Record<number, number> = {}
    for (let n = 0; n < 5000; n++) stacks[10_000 + n] = n + 1
    const pieces: Record<string, EquipmentPiece> = {}
    const itemIds = [KNIFE, 1202, 2301, 1101, 1501]
    for (let n = 1; n <= 50_000; n++) {
      pieces[`i${n}`] = { id: `i${n}`, itemId: itemIds[n % itemIds.length] ?? KNIFE, refine: n % 11, cards: n % 7 === 0 ? [PORING_CARD] : [] }
    }
    const storage: Storage = { stacks, pieces }
    const state = createNewGame(1)
    queryStorage(storage, data, ask({ text: 'knife' }), state.characters) // warm up

    const started = performance.now()
    const rows = queryStorage(storage, data, ask({ text: 'knife', sort: 'name' }), state.characters)
    const ms = performance.now() - started
    console.log(`queryStorage knife over 55,000 entries: ${ms.toFixed(1)} ms, ${rows.length} rows`)
    expect(rows.length).toBeGreaterThanOrEqual(10_000)
    // Plan limit is 150 ms on the owner's PC; the bound has headroom for a busy test run.
    if (BENCH) expect(ms).toBeLessThan(400)
  })
})
