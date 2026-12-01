import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { itemId } from '../fight/test-kit.ts'
import { itemsOnSale, priceToBuy, priceToSell } from '../shop/shop.ts'
import type { GameState } from '../state/types.ts'
import { applyCommand } from './commands.ts'
import { createNewGame } from './new-game.ts'
import { addCharacter, characterIn, debugGame, KNIGHT, pieceOf, play } from './test-kit.ts'

const data = loadTestData()
const RED_POTION = 501
const JELLOPY = 909
const refusal = (state: GameState, command: Parameters<typeof applyCommand>[2]) => applyCommand(state, data, command).error

/** A Knight and 1,000 zeny. */
const rich = (): GameState => play(addCharacter(debugGame(), data, KNIGHT).state, data, { kind: 'debugGiveZeny', amount: 1_000 })

describe('buy', () => {
  it('puts the items into the shared storage at the shop price, from anywhere', () => {
    const state = play(rich(), data, { kind: 'buy', itemId: RED_POTION, amount: 10 })
    expect(state.account.storage.stacks[RED_POTION]).toBe(10)
    expect(state.account.zeny).toBe(500)
  })

  it('makes a piece of its own for each piece of equipment', () => {
    const knife = itemId(data, 'Knife')
    const price = priceToBuy(rich(), data, knife) as number
    const state = play(play(rich(), data, { kind: 'debugGiveZeny', amount: 2 * price }), data, { kind: 'buy', itemId: knife, amount: 2 })
    // Two bought, beside the one of the starter kit.
    expect(Object.values(state.account.storage.pieces).filter((piece) => piece.itemId === knife)).toHaveLength(3)
    expect(state.account.zeny).toBe(1_000)
  })

  it('refuses what no shop sells, what the purse cannot pay, and nonsense', () => {
    const state = rich()
    expect(refusal(state, { kind: 'buy', itemId: JELLOPY, amount: 1 })).toMatchObject({ kind: 'notSold', itemId: JELLOPY })
    expect(refusal(state, { kind: 'buy', itemId: RED_POTION, amount: 21 })).toMatchObject({ kind: 'notEnoughZeny', need: 1_050, have: 1_000 })
    expect(refusal(state, { kind: 'buy', itemId: 99_999_999, amount: 1 })?.kind).toBe('unknownItem')
    expect(refusal(state, { kind: 'buy', itemId: RED_POTION, amount: 0 })?.kind).toBe('invalidInput')
    expect(refusal(state, { kind: 'buy', itemId: RED_POTION, amount: 1.5 })?.kind).toBe('invalidInput')
  })

  it('charges the price after the best Discount of the account: 24% off at level 10', () => {
    const merchant = addCharacter(rich(), data, { name: 'Trader', job: 'Merchant', baseLevel: 30, jobLevel: 20, skills: { MC_DISCOUNT: 10 } }).state
    expect(priceToBuy(merchant, data, RED_POTION)).toBe(38)
    expect(play(merchant, data, { kind: 'buy', itemId: RED_POTION, amount: 10 }).account.zeny).toBe(620)
  })

  it('lists the 269 items of the shops (Traditional Cookie left with the removed Bacsojin pet) and the 24 of the supply shop on sale', () => {
    expect(itemsOnSale(data)).toHaveLength(293)
    expect(itemsOnSale(data)).toContain(RED_POTION)
    expect(priceToBuy(rich(), data, JELLOPY)).toBeUndefined()
  })
})

describe('sell', () => {
  it('pays Item.sell for plain items out of the storage', () => {
    const state = play(rich(), data, { kind: 'debugGiveItem', itemId: JELLOPY, amount: 40 })
    const price = data.item(JELLOPY)?.sell as number
    expect(price).toBeGreaterThan(0)
    const sold = play(state, data, { kind: 'sell', itemId: JELLOPY, amount: 30 })
    expect(sold.account.zeny).toBe(1_000 + 30 * price)
    expect(sold.account.storage.stacks[JELLOPY]).toBe(10)
    expect(refusal(sold, { kind: 'sell', itemId: JELLOPY, amount: 11 })).toMatchObject({ kind: 'notEnoughInStorage', have: 10 })
    expect(refusal(sold, { kind: 'sell', itemId: JELLOPY, amount: 0 })?.kind).toBe('invalidInput')
  })

  it('pays more with Overcharge: 24% at level 10', () => {
    const merchant = addCharacter(rich(), data, { name: 'Trader', job: 'Merchant', baseLevel: 30, jobLevel: 20, skills: { MC_OVERCHARGE: 10 } }).state
    expect(priceToSell(rich(), data, RED_POTION)).toBe(25)
    expect(priceToSell(merchant, data, RED_POTION)).toBe(31)
  })

  it('sells one piece of equipment nobody wears, and refuses a worn one', () => {
    const state = play(rich(), data, { kind: 'debugGiveItem', itemId: itemId(data, 'Knife') })
    const knife = pieceOf(state, data, 'Knife')
    const sold = play(state, data, { kind: 'sell', pieceId: knife.id })
    expect(sold.account.storage.pieces[knife.id]).toBeUndefined()
    expect(sold.account.zeny).toBe(1_000 + (data.item(knife.itemId)?.sell ?? 0))
    expect(refusal(state, { kind: 'sell', pieceId: pieceOf(state, data, 'Claymore').id })).toMatchObject({ kind: 'pieceWorn', characterId: 'c1' })
    expect(refusal(state, { kind: 'sell', pieceId: 'i999' })?.kind).toBe('notInStorage')
  })
})

describe('sellMany', () => {
  const knifeId = itemId(data, 'Knife')
  /** 40 Jellopy, 5 Red Potions, a plain Knife, a +4 Knife and a carded Knife; the Knight wears his Claymore. */
  function stocked(): { state: GameState; plain: string; refined: string; carded: string } {
    let state = play(rich(), data, { kind: 'debugGiveItem', itemId: JELLOPY, amount: 40 }, { kind: 'debugGiveItem', itemId: RED_POTION, amount: 5 })
    const before = new Set(Object.keys(state.account.storage.pieces))
    state = play(state, data, { kind: 'debugGiveItem', itemId: knifeId }, { kind: 'debugGiveItem', itemId: knifeId, refine: 4 }, { kind: 'debugGiveItem', itemId: knifeId, cards: [4001] })
    const added = Object.values(state.account.storage.pieces).filter((piece) => !before.has(piece.id))
    const find = (test: (piece: (typeof added)[number]) => boolean): string => added.find(test)!.id
    return { state, plain: find((p) => p.refine === 0 && p.cards.length === 0), refined: find((p) => p.refine === 4), carded: find((p) => p.cards.length > 0) }
  }

  it('sells stacks and plain pieces at once for the sum of what each sell pays', () => {
    const { state, plain } = stocked()
    const one = play(play(state, data, { kind: 'sell', itemId: JELLOPY, amount: 40 }), data, { kind: 'sell', itemId: RED_POTION, amount: 2 }, { kind: 'sell', pieceId: plain })
    const many = play(state, data, { kind: 'sellMany', stacks: [{ itemId: JELLOPY, amount: 40 }, { itemId: RED_POTION, amount: 2 }], pieceIds: [plain] })
    expect(many).toEqual(one)
    expect(many.account.storage.stacks[JELLOPY]).toBeUndefined()
    expect(many.account.storage.stacks[RED_POTION]).toBe(3)
  })

  it('refined or carded gear only with the extra tick', () => {
    const { state, refined, carded } = stocked()
    expect(refusal(state, { kind: 'sellMany', stacks: [], pieceIds: [refined] })).toMatchObject({ kind: 'invalidInput', field: 'pieceIds' })
    expect(refusal(state, { kind: 'sellMany', stacks: [], pieceIds: [carded] })).toMatchObject({ kind: 'invalidInput', field: 'pieceIds' })
    const sold = play(state, data, { kind: 'sellMany', stacks: [], pieceIds: [refined, carded], refinedOrCarded: true })
    expect(sold.account.storage.pieces[refined]).toBeUndefined()
    expect(sold.account.storage.pieces[carded]).toBeUndefined()
  })

  it('all or nothing: a worn piece, a missing piece, too many, a duplicate or an unsellable item sells nothing', () => {
    const { state, plain } = stocked()
    const claymore = pieceOf(state, data, 'Claymore').id
    const sale = (extra: Partial<{ stacks: { itemId: number; amount: number }[]; pieceIds: string[] }>) =>
      refusal(state, { kind: 'sellMany', stacks: [{ itemId: JELLOPY, amount: 1 }], pieceIds: [plain], ...extra })
    expect(sale({ pieceIds: [plain, claymore] })).toMatchObject({ kind: 'pieceWorn', characterId: 'c1' })
    expect(sale({ pieceIds: [plain, plain] })?.kind).toBe('invalidInput')
    expect(sale({ pieceIds: ['i999'] })?.kind).toBe('notInStorage')
    expect(sale({ stacks: [{ itemId: JELLOPY, amount: 41 }] })).toMatchObject({ kind: 'notEnoughInStorage', have: 40 })
    expect(sale({ stacks: [{ itemId: JELLOPY, amount: 1 }, { itemId: JELLOPY, amount: 1 }] })?.kind).toBe('invalidInput')
    expect(sale({ stacks: [{ itemId: JELLOPY, amount: 0 }] })?.kind).toBe('invalidInput')
    expect(refusal(state, { kind: 'sellMany', stacks: [], pieceIds: [] })?.kind).toBe('invalidInput')
    expect(refusal(state, { kind: 'sellMany', stacks: 'all' as never, pieceIds: [] })?.kind).toBe('invalidInput')
    expect(applyCommand(state, data, { kind: 'sellMany', stacks: [], pieceIds: [plain, claymore] }).state).toBe(state)
  })
})

describe('setRestock', () => {
  it('stores the list, copied', () => {
    const rules = [{ itemId: RED_POTION, amount: 50, extra: true }]
    const state = play(rich(), data, { kind: 'setRestock', characterId: 'c1', rules })
    expect(characterIn(state, 'c1').restock).toEqual([{ itemId: RED_POTION, amount: 50 }])
  })

  it('refuses equipment, an item listed twice, a bad amount, a list that is too long and an unknown character', () => {
    const state = rich()
    const set = (rules: unknown) => refusal(state, { kind: 'setRestock', characterId: 'c1', rules: rules as never })?.kind
    expect(set([{ itemId: itemId(data, 'Knife'), amount: 1 }])).toBe('invalidInput')
    expect(set([{ itemId: RED_POTION, amount: 1 }, { itemId: RED_POTION, amount: 2 }])).toBe('invalidInput')
    expect(set([{ itemId: RED_POTION, amount: -1 }])).toBe('invalidInput')
    expect(set([null])).toBe('invalidInput')
    expect(set('potions')).toBe('invalidInput')
    expect(set(Array.from({ length: 21 }, (_, n) => ({ itemId: 501 + n, amount: 1 })))).toBe('invalidInput')
    expect(refusal(state, { kind: 'setRestock', characterId: 'c9', rules: [] })?.kind).toBe('unknownCharacter')
  })
})

describe('setDebug and debugGiveZeny', () => {
  it('switches the debug commands on and off', () => {
    const fresh = createNewGame(1)
    expect(refusal(fresh, { kind: 'debugGiveZeny', amount: 5 })?.kind).toBe('debugOff')
    const on = play(fresh, data, { kind: 'setDebug', on: true })
    expect(on.settings.debug).toBe(true)
    expect(play(on, data, { kind: 'debugGiveZeny', amount: 5 }).account.zeny).toBe(5)
    expect(play(on, data, { kind: 'setDebug', on: false }).settings.debug).toBe(false)
    expect(refusal(fresh, { kind: 'setDebug', on: 'yes' as never })?.kind).toBe('invalidInput')
    expect(refusal(on, { kind: 'debugGiveZeny', amount: -5 })?.kind).toBe('invalidInput')
  })
})

describe('the command setPartyMap replaced', () => {
  /** Source folders of every package, tool and app of the workspace. */
  function sources(dir: string): string[] {
    return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      if (entry.name === 'node_modules' || entry.name.startsWith('.')) return []
      const path = join(dir, entry.name)
      if (entry.isDirectory()) return sources(path)
      return /\.tsx?$/.test(entry.name) ? [path] : []
    })
  }

  it('is sent by nothing in the repo any more', () => {
    const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
    const old = 'set' + 'TargetMap'
    const users = ['packages', 'tools', 'apps'].flatMap((top) => sources(join(root, top))).filter((file) => readFileSync(file, 'utf8').includes(old))
    expect(users).toEqual([])
  })
})
