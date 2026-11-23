import type { Shop } from '@ro-idle/game-data'
import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { restockParty } from '../party/restock.ts'
import { openDraft } from '../engine/draft.ts'
import { applyCommand } from '../engine/commands.ts'
import { addCharacter, characterIn, debugGame, play } from '../engine/test-kit.ts'
import { itemId } from '../fight/test-kit.ts'
import { tuning } from '../tuning.ts'
import { townShops } from '../world/town.ts'
import { itemsOnSale, priceToBuy, shopPrice } from './shop.ts'
import { supplyItemIds, supplyPrice } from './supply-shop.ts'

const data = loadTestData()
const id = (name: string) => itemId(data, name)

describe('the supply shop table', () => {
  it('has 24 items, 13 at the reference price (read from items.json) and 11 chosen, all real and none twice', () => {
    expect(tuning.supplyShop).toHaveLength(24)
    expect(new Set(supplyItemIds()).size).toBe(24)
    expect(tuning.supplyShop.filter((o) => o.priceSource === 'reference')).toHaveLength(13)
    expect(tuning.supplyShop.filter((o) => o.priceSource === 'chosen')).toHaveLength(11)
    for (const offer of tuning.supplyShop) {
      const item = data.item(offer.itemId)
      expect(item, String(offer.itemId)).toBeDefined()
      if (offer.priceSource === 'reference') expect(offer.price, item?.aegisName).toBe(item?.buy)
      else expect(offer.price, item?.aegisName).toBeGreaterThan(item?.buy ?? 0)
    }
  })

  it('resolves the plan names to these ids', () => {
    expect(supplyPrice(id('Holy_Water'))).toBe(200)
    expect(supplyPrice(id('Medicine_Bowl'))).toBe(8)
    expect(supplyPrice(id('Fire_Bottle'))).toBe(2_000)
    expect(supplyPrice(id('Yggdrasilberry'))).toBeUndefined()
    expect(supplyPrice(id('Royal_Jelly'))).toBeUndefined()
    expect(itemsOnSale(data)).toContain(id('Poison_Bottle'))
  })
})

describe('the buy command', () => {
  const rich = () => play(debugGame(), data, { kind: 'debugGiveZeny', amount: 10_000 })

  it('sells Holy Water at 200 and Medicine Bowl at its reference price', () => {
    const state = play(rich(), data, { kind: 'buy', itemId: id('Holy_Water'), amount: 3 }, { kind: 'buy', itemId: id('Medicine_Bowl'), amount: 5 })
    expect(state.account.storage.stacks[id('Holy_Water')]).toBe(3)
    expect(state.account.storage.stacks[id('Medicine_Bowl')]).toBe(5)
    expect(state.account.zeny).toBe(10_000 - 600 - 40)
    expect(priceToBuy(rich(), data, id('Medicine_Bowl'))).toBe(data.item(id('Medicine_Bowl'))?.buy)
  })

  it('still refuses an item no shop sells, such as Royal Jelly', () => {
    expect(applyCommand(rich(), data, { kind: 'buy', itemId: id('Royal_Jelly'), amount: 1 }).error?.kind).toBe('notSold')
  })

  it('charges the lowest price when a real shop and the supply shop both sell an item', () => {
    const holy = id('Holy_Water')
    const shop = (price: number): Shop => ({ map: 'x', items: [{ itemId: holy, price }] }) as unknown as Shop
    expect(shopPrice([shop(50)], holy)).toBe(50)
    expect(shopPrice([shop(500)], holy)).toBe(200)
    expect(shopPrice([], holy)).toBe(200)
  })
})

describe('restock', () => {
  /** A character of the job with a rule for the item, ready to be restocked in the town. */
  function restocked(job: string, item: string, amount: number, town: string, zeny: number) {
    const built = addCharacter(debugGame(), data, { job, baseLevel: 60, jobLevel: 40, stats: { str: 40, vit: 20 } })
    const state = play(built.state, data, { kind: 'debugGiveZeny', amount: zeny }, { kind: 'setRestock', characterId: built.id, rules: [{ itemId: id(item), amount }] })
    const draft = openDraft(state)
    const party = Object.values(state.parties).find((p) => p.members.includes(built.id))
    if (party === undefined) throw new Error('no party')
    const result = restockParty(draft, data, party, townShops(data, town))
    return { draft, result, character: characterIn(draft.state, built.id) }
  }

  it('still buys Blue Gemstone for a Wizard from the real shop', () => {
    const { result, character, draft } = restocked('Wizard', 'Blue_Gemstone', 5, 'geffen', 10_000)
    expect(result.lines).toEqual([{ characterId: character.id, itemId: id('Blue_Gemstone'), fromStorage: 0, fromShop: 5 }])
    expect(character.carried[id('Blue_Gemstone')]).toBe(5)
    expect(draft.state.account.zeny).toBe(10_000 - 5 * 600)
  })

  it("buys a Creator's Bottle Grenades and Acid Bottles from the supply shop at the tuned price", () => {
    for (const name of ['Fire_Bottle', 'Acid_Bottle']) {
      const { result, character, draft } = restocked('Alchemist', name, 4, 'alberta', 10_000)
      expect(result.lines[0]).toMatchObject({ itemId: id(name), fromShop: 4 })
      expect(character.carried[id(name)]).toBe(4)
      expect(draft.state.account.zeny).toBe(10_000 - 4 * supplyPrice(id(name))!)
    }
  })

  it('buys as many as the zeny allows from the supply shop', () => {
    const { result } = restocked('Alchemist', 'Fire_Bottle', 4, 'alberta', 4_500)
    expect(result.lines[0]?.fromShop).toBe(2)
  })
})
