import { applyCommand, createNewGame, EMBRYO_ITEM_ID, homunculusRow, newHomunculus, type GameState } from '@ro-idle/game-core'
import { describe, expect, it } from 'vitest'
import { boundedStacks, jobWarning, lootPlan, parseMaxEach, pickKeys, plainPiecesOf, planText, sellManyCommand, sellPlan } from './bulk-sell.ts'
import { getGameData } from '../../data/game-data.ts'
import { gameDataFiles } from '@ro-idle/game-data/bundle'
import { jobKeep, refineOres, stackRows, supplyKeep, type StorageRow } from './storage-rows.ts'

const data = getGameData()
const NO_ORES: ReadonlySet<number> = new Set()
const NO_SUPPLIES: ReadonlySet<number> = new Set()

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
    expect(planText(plan)).toBe('Sell 3 stacks and 1 piece of gear (172 items) for 565 z? Kept: 1 worn, 2 refined or carded, 1 no NPC buys.')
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
    expect(parseMaxEach('1,240 z')).toBe(1240)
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

describe('Sell loot (Review Focus 4)', () => {
  // A real card's filter tab is 'etc' (itemFilter sends type Card to the default), so the type has to keep it out.
  const realCard = row({ key: 's:4001', itemId: 4001, type: 'Card', filter: 'etc', sellEach: 10 })
  const potion = row({ key: 's:501', itemId: 501, type: 'Healing', filter: 'usable', sellEach: 25 })
  const trunk = row({ key: 's:1068', itemId: 1068, amount: 6, sellEach: 5 })
  const tameItem = row({ key: 's:619', itemId: 619, type: 'Etc', filter: 'pets', sellEach: 7 })
  const loot = [jellopy, fluff, realCard, card, knife, refined, carded, worn, unsold, potion, trunk, tameItem]

  it('sells only plain misc stacks that an NPC buys', () => {
    const plan = lootPlan(loot, new Map(), NO_ORES, NO_SUPPLIES)
    expect(plan.stacks).toEqual([{ itemId: 909, amount: 150 }, { itemId: 914, amount: 20 }, { itemId: 1068, amount: 6 }])
    expect(plan.pieceIds).toEqual([])
    expect(plan.items).toBe(176)
    expect(plan.zeny).toBe(150 * 3 + 20 * 4 + 6 * 5)
    expect(sellManyCommand(plan, false)).toEqual({ kind: 'sellMany', stacks: plan.stacks, pieceIds: [] })
  })
  it('never sells cards', () => {
    const plan = lootPlan([realCard, card], new Map(), NO_ORES, NO_SUPPLIES)
    expect(plan.stacks).toEqual([])
    expect(plan.items).toBe(0)
  })
  it('never sells equipment, plain, worn, refined or carded', () => {
    const plan = lootPlan([knife, refined, carded, worn], new Map(), NO_ORES, NO_SUPPLIES)
    expect(plan.pieceIds).toEqual([])
    expect(plan.items).toBe(0)
    // Even a gear stack row (no piece id) stays.
    expect(lootPlan([row({ key: 's:1201', itemId: 1201, type: 'Weapon', filter: 'etc', amount: 2 })], new Map(), NO_ORES, NO_SUPPLIES).items).toBe(0)
  })
  it('keeps what a next job change asks for and sells only the excess', () => {
    // A met requirement (150 held, 20 asked) still keeps its 20; a stack at or under its keep amount stays whole.
    const plan = lootPlan(loot, new Map([[909, 20], [1068, 13]]), NO_ORES, NO_SUPPLIES)
    expect(plan.stacks).toEqual([{ itemId: 909, amount: 130 }, { itemId: 914, amount: 20 }])
    expect(plan.items).toBe(150)
    expect(plan.zeny).toBe(130 * 3 + 20 * 4)
    expect(lootPlan([jellopy], new Map([[909, 150]]), NO_ORES, NO_SUPPLIES).items).toBe(0)
  })
  it('never sells refine ores (from the refine data)', () => {
    const oridecon = row({ key: 's:984', itemId: 984, name: 'Oridecon', baseName: 'Oridecon', amount: 4, sellEach: 550 })
    const rough = row({ key: 's:756', itemId: 756, name: 'Rough Oridecon', baseName: 'Rough Oridecon', amount: 9, sellEach: 275 })
    const ores = refineOres(data)
    for (const id of [984, 985, 756, 757, 1010, 1011]) expect(ores.has(id)).toBe(true)
    expect(ores.has(909)).toBe(false)
    expect(lootPlan([oridecon, rough, fluff], new Map(), ores, NO_SUPPLIES).stacks).toEqual([{ itemId: 914, amount: 20 }])
  })
  it('nothing to sell: an empty plan and no command', () => {
    const plan = lootPlan([realCard, knife, potion, unsold, worn], new Map(), NO_ORES, NO_SUPPLIES)
    expect(plan.items).toBe(0)
    expect(sellManyCommand(plan, false)).toBeNull()
  })
})

describe('Sell loot keeps the supplies the game takes from storage (fix F1)', () => {
  const BLUE_GEMSTONE = 717
  const SCELL = 911
  const start = applyCommand(createNewGame(1), data, { kind: 'createCharacter', name: 'Aldric', gender: 'Male', hair: { style: 1, color: 0 } }).state
  const withStorage = (state: GameState, stacks: Record<number, number>): GameState =>
    ({ ...state, account: { ...state.account, storage: { ...state.account.storage, stacks: { ...state.account.storage.stacks, ...stacks } } } })
  const withC1 = (state: GameState, change: Partial<GameState['characters'][string]>): GameState =>
    ({ ...state, characters: { ...state.characters, c1: { ...state.characters.c1!, ...change } } })
  const planOf = (state: GameState) => lootPlan(stackRows(state, data), jobKeep(state, data), refineOres(data), supplyKeep(state, data))
  const sold = (state: GameState) => planOf(state).stacks.map((stack) => stack.itemId)

  it('a restock rule on Blue Gemstone with 50 in storage: none of it is loot', () => {
    const plain = withStorage(start, { [BLUE_GEMSTONE]: 50 })
    expect(data.item(BLUE_GEMSTONE)!.type).toBe('Etc')
    expect(sold(plain)).toContain(BLUE_GEMSTONE)
    const restocking = withC1(plain, { restock: [{ itemId: BLUE_GEMSTONE, amount: 30 }] })
    expect(supplyKeep(restocking, data).has(BLUE_GEMSTONE)).toBe(true)
    expect(sold(restocking)).not.toContain(BLUE_GEMSTONE)
  })
  it('a character with a Vanilmirth and Scell in storage: Scell is not loot', () => {
    const plain = withStorage(start, { [SCELL]: 40 })
    expect(sold(plain)).toContain(SCELL)
    const row = homunculusRow(data, 'Vanilmirth')!
    expect(row.foodItemId).toBe(SCELL)
    const owning = withC1(plain, { homunculus: newHomunculus(row, 0) })
    expect(supplyKeep(owning, data).has(SCELL)).toBe(true)
    expect(sold(owning)).not.toContain(SCELL)
  })
  it('a skill rule that uses a gemstone keeps it; a switched-off one does not', () => {
    const SAFETY_WALL = 12 // uses a Blue Gemstone
    const rule = { id: 'r1', when: { kind: 'all' as const, conditions: [] }, then: { kind: 'skill' as const, skillId: SAFETY_WALL, level: 1, target: 'self' as const } }
    const on = withC1(withStorage(start, { [BLUE_GEMSTONE]: 50 }), { skillRules: [rule] as never })
    expect(supplyKeep(on, data).has(BLUE_GEMSTONE)).toBe(true)
    const off = withC1(on, { skillRules: [{ ...rule, enabled: false }] as never })
    expect(supplyKeep(off, data).has(BLUE_GEMSTONE)).toBe(false)
  })
  it('the pet out with a character keeps its food', () => {
    const pet = gameDataFiles['pets.json'].find((row) => row.foodItemId !== null && data.item(row.foodItemId)?.type === 'Etc')!
    const owning = withC1({ ...start, account: { ...start.account, pets: { pet1: { id: 'pet1', mobId: pet.mobId, name: 'P', intimacy: 250, hunger: 100, accessory: false, nextHungerAtMs: 0, upkeepStopped: null } } } }, { petId: 'pet1' })
    expect(supplyKeep(owning, data).has(pet.foodItemId!)).toBe(true)
    expect(supplyKeep(start, data).has(pet.foodItemId!)).toBe(false)
  })
  it('always keeps Embryo', () => {
    expect(supplyKeep(start, data).has(EMBRYO_ITEM_ID)).toBe(true)
    expect(sold(withStorage(start, { [EMBRYO_ITEM_ID]: 3 }))).not.toContain(EMBRYO_ITEM_ID)
  })
  it('lootPlan leaves out every supply item, as it does ores', () => {
    expect(lootPlan([jellopy, fluff], new Map(), NO_ORES, new Set([914])).stacks).toEqual([{ itemId: 909, amount: 150 }])
  })
})

describe('Sell loot keeps job items for every character (fix F2)', () => {
  const start = applyCommand(createNewGame(1), data, { kind: 'createCharacter', name: 'Aldric', gender: 'Male', hair: { style: 1, color: 0 } }).state
  const twoNovices = (jellopy: number): GameState => ({
    ...start,
    characters: { c1: start.characters.c1!, c2: { ...start.characters.c1!, id: 'c2' } },
    account: { ...start.account, storage: { ...start.account.storage, stacks: { 909: jellopy } } }
  })
  const jellopySold = (state: GameState) =>
    lootPlan(stackRows(state, data), jobKeep(state, data), refineOres(data), supplyKeep(state, data)).stacks.find((stack) => stack.itemId === 909)?.amount ?? 0
  it('two Novices and 40 Jellopy: none sells', () => {
    expect(jellopySold(twoNovices(40))).toBe(0)
  })
  it('two Novices and 50 Jellopy: 10 sell', () => {
    expect(jellopySold(twoNovices(50))).toBe(10)
  })
})

describe('jobWarning (fix F3)', () => {
  const gem = row({ key: 's:717', itemId: 717, name: 'Blue Gemstone', baseName: 'Blue Gemstone', amount: 50, sellEach: 300 })
  const keep = new Map([[909, 20], [914, 20]])
  const supplies = new Set([717])
  it('names each selected stack whose sale leaves less than its job keep, with the keep', () => {
    expect(jobWarning([jellopy, fluff, knife], keep, new Set())).toBe('Kept for a job change or supplies: Jellopy (20), Jellopy (20). They will be sold too.')
  })
  it('names a supply item, even with no keep', () => {
    expect(jobWarning([gem, knife], new Map(), supplies)).toBe('Kept for a job change or supplies: Blue Gemstone. They will be sold too.')
  })
  it('a chosen quantity that leaves the keep is no warning; one that cuts into it is', () => {
    expect(jobWarning([jellopy], keep, new Set(), { [jellopy.key]: 130 })).toBeNull()
    expect(jobWarning([jellopy], keep, new Set(), { [jellopy.key]: 131 })).toBe('Kept for a job change or supplies: Jellopy (20). They will be sold too.')
  })
  it('is null when no selected item is kept; unsellable rows never warn', () => {
    expect(jobWarning([knife], keep, supplies)).toBeNull()
    expect(jobWarning([row({ key: 's:7000', itemId: 7000, sellEach: 0 })], new Map([[7000, 5]]), new Set([7000]))).toBeNull()
  })
})

describe('boundedStacks (Task 5.3 fix 2)', () => {
  it('sells per item the smaller of confirmed and current, and drops items no longer loot', () => {
    const confirmed = [{ itemId: 909, amount: 130 }, { itemId: 914, amount: 20 }, { itemId: 1019, amount: 100 }]
    const fresh = [{ itemId: 909, amount: 180 }, { itemId: 1019, amount: 40 }, { itemId: 7000, amount: 5 }]
    expect(boundedStacks(confirmed, fresh)).toEqual([{ itemId: 909, amount: 130 }, { itemId: 1019, amount: 40 }])
    expect(boundedStacks(confirmed, [])).toEqual([])
  })
})
