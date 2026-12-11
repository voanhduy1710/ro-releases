import type { GameEvent } from '@ro-idle/game-core'
import type { FeedEntry } from '../../store/feed.ts'
import { applyCommand, createNewGame, type GameState } from '@ro-idle/game-core'
import { describe, expect, it } from 'vitest'
import { getGameData } from '../../data/game-data.ts'
import { buyCommand, effectLine, parseAmount, sellCommand } from './item-facts.ts'
import { queryStorage } from '@ro-idle/game-core'
import { gameDataFiles } from '@ro-idle/game-data/bundle'
import { allRows, filterOf, itemFilter, matchesFilter, FILTERS, INVENTORY_FILTERS, nextSort, presenceOf, priceLevels, queryOf, recentItemIds, jobKeep, jobNeeds, needText, namesKey, parseNames, rowByKey, rowByKeyWith, rowsOf, shopRows, storageRows } from './storage-rows.ts'

const data = getGameData()
const JELLOPY = 909
const RED_POTION = 501
const KNIFE = 1201
const PORING_CARD = 4001

describe('owner item categories', () => {
  it('uses the rAthena types, with taming items taking priority over usable', () => {
    expect(['Healing', 'Usable', 'DelayConsume'].map((type) => filterOf(type as 'Usable'))).toEqual(['usable', 'usable', 'usable'])
    expect(filterOf('Cash')).toBe('premium')
    expect(filterOf('ShadowGear')).toBe('equipment')
    expect(filterOf('Ammo')).toBe('ammo')
    expect(filterOf('PetArmor')).toBe('pets')
    expect(filterOf('PetEgg')).toBe('pets')
    expect(filterOf('Card')).toBe('etc')
    const tame = data.itemByName('Unripe_Apple')!
    expect(itemFilter(tame)).toBe('pets')
    expect(matchesFilter(tame, 'usable')).toBe(false)
    expect(matchesFilter(tame, 'usable', true)).toBe(true)
    expect(matchesFilter(tame, 'etc', true)).toBe(false)
    expect(matchesFilter(data.item(PORING_CARD)!, 'etc')).toBe(true)
    expect(matchesFilter(data.item(PORING_CARD)!, 'etc', true)).toBe(false)
    expect(FILTERS.map((tab) => tab.label)).toEqual(['Usable', 'Equipment', 'Ammo', 'Pets', 'Misc', 'Premium'])
    expect(INVENTORY_FILTERS.map((tab) => tab.label)).toEqual(['Usable', 'Weapon', 'Armor', 'Card', 'Premium', 'Misc'])
    expect(shopRows(createNewGame(1), data, { filter: 'all', query: '' }).every((row) => row.type !== 'Card')).toBe(true)
  })
  it('every imported item belongs to exactly one tab in either view', () => {
    for (const item of gameDataFiles['items.json']) {
      expect(FILTERS.filter((tab) => matchesFilter(item, tab.key)).length, item.aegisName).toBe(1)
      expect(INVENTORY_FILTERS.filter((tab) => matchesFilter(item, tab.key, true)).length, item.aegisName).toBe(1)
    }
  })
})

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

describe('queryOf + rowsOf (the screen through queryStorage)', () => {
  const state = stateWithItems()
  const run = (over: Partial<Parameters<typeof queryOf>[0]> = {}) =>
    rowsOf(queryStorage(state.account.storage, data, queryOf({ ...view, ...over }), state.characters), state, data)

  it('builds the same rows as allRows', () => {
    const byKey = new Map(allRows(state, data).map((row) => [row.key, row]))
    const rows = run()
    expect(rows).toHaveLength(5)
    for (const row of rows) expect(row).toEqual(byKey.get(row.key))
  })

  it('filters by tab: Misc takes Etc and Card; Usable takes potions', () => {
    expect(queryOf({ ...view, filter: 'etc' }).types?.sort()).toEqual(['Card', 'Etc'])
    expect(queryOf({ ...view, filter: 'all' }).types).toBeNull()
    expect(run({ filter: 'usable' }).map((row) => row.key)).toEqual([`s:${RED_POTION}`])
    expect(run({ filter: 'cards' }).map((row) => row.key)).toEqual([`s:${PORING_CARD}`])
  })

  it('amount and sell value put the biggest first; reversed turns any sort round', () => {
    expect(run({ sort: 'amount' })[0]?.key).toBe(`s:${JELLOPY}`)
    expect(run({ sort: 'amount', reversed: true }).at(-1)?.key).toBe(`s:${JELLOPY}`)
    expect(run({ sort: 'name' })[0]?.baseName).toBe('Jellopy')
    expect(run({ sort: 'name', reversed: true })[0]?.baseName).toBe('Red Potion')
  })

  it('searches names and the cards in a piece', () => {
    expect(run({ query: 'poring' }).map((row) => row.key).sort()).toEqual(['p:i1', `s:${PORING_CARD}`])
  })

  it('reads "+4" as a refine and "[3]" as card slots; the other words search names', () => {
    expect(queryOf({ ...view, query: ' +4  knife [3] ' })).toMatchObject({ text: 'knife', refine: 4, slots: 3 })
    expect(queryOf({ ...view, query: 'knife' })).toMatchObject({ text: 'knife', refine: null, slots: null })
    expect(run({ query: '+4' }).map((row) => row.key)).toEqual(['p:i1'])
    expect(run({ query: '+4 knife' }).map((row) => row.key)).toEqual(['p:i1'])
    expect(run({ query: 'knife [3]' }).map((row) => row.key)).toEqual(['p:i1', 'p:i2'])
    expect(run({ query: '[4]' })).toEqual([])
  })

  it('sorts same-name pieces with the highest refine first', () => {
    expect(run({ query: 'knife' }).map((row) => row.key)).toEqual(['p:i1', 'p:i2'])
  })

  it('builds rows with the amounts as they are now and drops what is gone', () => {
    const results = queryStorage(state.account.storage, data, queryOf(view), state.characters)
    const later: GameState = {
      ...state,
      account: { ...state.account, storage: { stacks: { ...state.account.storage.stacks, [JELLOPY]: 5, [RED_POTION]: 0 }, pieces: { i1: state.account.storage.pieces.i1! } } }
    }
    const rows = rowsOf(results, later, data)
    expect(rows.find((row) => row.key === `s:${JELLOPY}`)?.amount).toBe(5)
    expect(rows.some((row) => row.key === `s:${RED_POTION}` || row.key === 'p:i2')).toBe(false)
    expect(presenceOf(results, later.account.storage).split('').filter((mark) => mark === '0')).toHaveLength(2)
  })

  it('price levels read only Discount and Overcharge', () => {
    expect(priceLevels(state)).toBe('0/0')
  })

  it('finds one row by its key, fresh from the state, or null when it is gone', () => {
    expect(rowByKey(state, data, `s:${JELLOPY}`)?.amount).toBe(1243)
    expect(rowByKey(state, data, 'p:i1')?.name).toBe('+4 Knife [3]')
    expect(rowByKey(state, data, 'p:nope')).toBeNull()
    expect(rowByKey(state, data, 's:12345678')).toBeNull()
  })
})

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
    expect(storageRows(rows, { ...view, filter: 'etc' }).map((r) => r.itemId)).toEqual([JELLOPY, PORING_CARD])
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

describe('recentItemIds', () => {
  const entry = (seq: number, event: GameEvent): FeedEntry => ({ seq, atMs: seq, event })
  const drop = (itemId: number): GameEvent => ({ kind: 'drop', atMs: 0, partyId: 'p1', mobId: 1, itemId, amount: 1, pieceId: null })

  it('lists item ids from drop and autoSold events, newest first, each once', () => {
    const feed = [
      entry(1, drop(909)), entry(2, drop(914)),
      entry(3, { kind: 'autoSold', atMs: 0, itemId: 501, amount: 5, zeny: 50 }),
      entry(4, { kind: 'death', atMs: 0, partyId: 'p1', id: 'm1' }),
      entry(5, drop(909))
    ]
    expect(recentItemIds(feed)).toEqual([909, 501, 914])
    expect(recentItemIds([])).toEqual([])
  })

  it('a recent filter keeps every item whatever its type', () => {
    expect(matchesFilter(data.item(KNIFE)!, 'recent')).toBe(true)
    expect(matchesFilter(data.item(JELLOPY)!, 'recent')).toBe(true)
  })
})

describe('jobNeeds', () => {
  const start = applyCommand(createNewGame(1), data, { kind: 'createCharacter', name: 'Aldric', gender: 'Male', hair: { style: 1, color: 0 } }).state
  const BARREN_TRUNK = 1068
  function withGoals(goals: Record<string, string | null>, stacks: Record<number, number>): GameState {
    const base = start.characters.c1!
    const characters = Object.fromEntries(Object.entries(goals).map(([id, jobGoal]) => [id, { ...base, id, jobLevel: 10, skills: { ...base.skills, 1: 9 }, jobGoal }]))
    return { ...start, characters, account: { ...start.account, storage: { ...start.account.storage, stacks } } }
  }
  it('lists the items a job goal still lacks with the amount missing', () => {
    const needs = jobNeeds(withGoals({ c1: 'Archer' }, { [BARREN_TRUNK]: 6 }), data)
    expect(needs.get(BARREN_TRUNK)).toEqual({ job: 'Archer', count: 1, missing: 7 })
    expect(needText(needs.get(BARREN_TRUNK)!)).toBe('Archer needs 7')
  })
  it('is empty with no job goal, and omits items already held', () => {
    expect(jobNeeds(withGoals({ c1: null }, {}), data).size).toBe(0)
    expect(jobNeeds(withGoals({ c1: 'Archer' }, { [BARREN_TRUNK]: 13 }), data).size).toBe(0)
  })
  it('keeps the larger shortfall when several jobs need one item', () => {
    const JELLOPY = 909 // Swordman asks 20, Mage asks 3
    const needs = jobNeeds(withGoals({ c1: 'Swordman', c2: 'Mage' }, {}), data)
    expect(needs.get(JELLOPY)).toEqual({ job: '2 jobs', count: 2, missing: 20 })
    expect(needText({ job: '2 jobs', count: 2, missing: 35 })).toBe('2 jobs need 35')
  })
})

describe('jobKeep (Task 5.3 fix 1)', () => {
  const start = applyCommand(createNewGame(1), data, { kind: 'createCharacter', name: 'Aldric', gender: 'Male', hair: { style: 1, color: 0 } }).state
  const JELLOPY = 909
  const FLUFF = 914
  const BARREN_TRUNK = 1068
  function withJobs(jobs: Record<string, { job: string; jobGoal?: string | null }>, stacks: Record<number, number> = {}): GameState {
    const base = start.characters.c1!
    const characters = Object.fromEntries(Object.entries(jobs).map(([id, extra]) => [id, { ...base, id, jobGoal: null, ...extra }]))
    return { ...start, characters, account: { ...start.account, storage: { ...start.account.storage, stacks } } }
  }
  it('keeps a requirement that is already met (Novice: Swordman and Acolyte ask 20 Jellopy / Fluff)', () => {
    const keep = jobKeep(withJobs({ c1: { job: 'Novice', jobGoal: 'Swordman' } }, { [JELLOPY]: 150, [FLUFF]: 20 }), data)
    expect(keep.get(JELLOPY)).toBe(20)
    expect(keep.get(FLUFF)).toBe(20)
  })
  it('protects the next jobs of a character with no goal', () => {
    const keep = jobKeep(withJobs({ c1: { job: 'Novice' } }), data)
    expect(keep.get(BARREN_TRUNK)).toBe(13)
    expect(keep.get(JELLOPY)).toBe(20)
  })
  it('a character mid job change keeps nothing: its hand-in items left storage when the change started', () => {
    const state = withJobs({ c1: { job: 'Novice' } })
    const changing = { ...state, characters: { c1: { ...state.characters.c1!, jobChange: { toJob: 'Swordman', readyAtMs: 1 } } } }
    expect(jobKeep(changing, data).size).toBe(0)
  })
  it('per character the largest amount its next jobs ask for, added up over characters (fix F2: one shared storage)', () => {
    expect(jobKeep(withJobs({ c1: { job: 'Archer' } }), data).get(JELLOPY)).toBe(3)
    expect(jobKeep(withJobs({ c1: { job: 'Archer' }, c2: { job: 'Novice' } }), data).get(JELLOPY)).toBe(23)
    expect(jobKeep(withJobs({ c1: { job: 'Novice' }, c2: { job: 'Archer' } }), data).get(JELLOPY)).toBe(23)
    expect(jobKeep(withJobs({ c1: { job: 'Novice' }, c2: { job: 'Novice' }, c3: { job: 'Novice' } }), data).get(JELLOPY)).toBe(60)
  })
})

describe('names key and rowByKeyWith (fix F5)', () => {
  it('reads the names back in order, names with any text', () => {
    const state = applyCommand(createNewGame(1), data, { kind: 'createCharacter', name: 'Al | dric:1', gender: 'Male', hair: { style: 1, color: 0 } }).state
    expect(parseNames(namesKey(state))).toEqual([{ id: 'c1', name: 'Al | dric:1' }])
    expect(parseNames('')).toEqual([])
  })
  it('gives the same row as rowByKey, with the worn set handed in', () => {
    const state = applyCommand(createNewGame(1), data, { kind: 'createCharacter', name: 'Aldric', gender: 'Male', hair: { style: 1, color: 0 } }).state
    const wornId = Object.values(state.characters.c1!.equipment).find((id) => id !== undefined)!
    expect(rowByKeyWith(state, data, `p:${wornId}`, new Set([wornId]))).toEqual(rowByKey(state, data, `p:${wornId}`))
    expect(rowByKey(state, data, `p:${wornId}`)?.worn).toBe(true)
  })
})
