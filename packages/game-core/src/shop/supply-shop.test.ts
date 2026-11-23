import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import type { GameEvent } from '../fight/events.ts'
import { advance } from '../engine/advance.ts'
import { addCharacter, characterIn, debugGame, farmAt, play, skillId } from '../engine/test-kit.ts'
import type { Build } from '../engine/test-kit.ts'
import type { GameState, Party, RestockRule } from '../state/types.ts'
import { tuning } from '../tuning.ts'
import { townOf, townShops } from '../world/town.ts'
import { itemsOnSale, priceToBuy } from './shop.ts'
import { restockShops, SUPPLY_SHOP } from './supply-shop.ts'

const data = loadTestData()
const HOUR = 3_600_000
const BLUE_GEMSTONE = 717
const BOTTLE_GRENADE = 7135
const ACID_BOTTLE = 7136

/** The lines of the plan's table whose price is the builder's, not the reference's buy price. */
const CHOSEN: Record<number, number> = { 7135: 200, 7136: 200, 7139: 200, 7137: 200, 7138: 200, 523: 20, 12114: 2, 12115: 2, 12116: 2, 12117: 2 }

const party = (state: GameState): Party => state.parties.p1 as Party
const of = <K extends GameEvent['kind']>(events: GameEvent[], kind: K): Extract<GameEvent, { kind: K }>[] =>
  events.filter((e): e is Extract<GameEvent, { kind: K }> => e.kind === kind)

function until(state: GameState, kind: Party['activity']['kind']): { state: GameState; events: GameEvent[] } {
  const events: GameEvent[] = []
  const end = state.clockMs + HOUR
  while (party(state).activity.kind !== kind) {
    if (state.clockMs >= end) throw new Error(`the party never came to be ${kind}; it is ${party(state).activity.kind}`)
    const step = advance(state, data, 1_000)
    state = step.state
    events.push(...step.events)
  }
  return { state, events }
}

function farming(build: Build, rules: RestockRule[], map: string, zeny: number): GameState {
  let state = addCharacter(debugGame(), data, build).state
  state = play(state, data, { kind: 'debugGiveZeny', amount: zeny }, { kind: 'setRestock', characterId: 'c1', rules })
  return farmAt(state, data, map)
}

describe('the supply shop', () => {
  it("sells the plan's table: the reference's buy price, or the builder's price where the reference has a token one", () => {
    expect(SUPPLY_SHOP.items).toHaveLength(23)
    for (const line of tuning.supplyShop) {
      const reference = data.item(line.itemId)?.buy
      expect(reference, `item ${line.itemId}`).toBe(CHOSEN[line.itemId] ?? line.price)
      // Every one of them is sold by no imported shop.
      expect(data.shops().some((shop) => shop.items.some((offer) => offer.itemId === line.itemId))).toBe(false)
    }
    // The plan table's chosen prices for the ten token-priced lines.
    const tuned = Object.fromEntries(tuning.supplyShop.map((line) => [line.itemId, line.price]))
    expect(Object.fromEntries(Object.keys(CHOSEN).map((id) => [id, tuned[Number(id)]]))).toEqual({
      7135: 2_000, 7136: 2_000, 7139: 2_000, 7137: 2_000, 7138: 2_000, 523: 200, 12114: 1_500, 12115: 1_500, 12116: 1_500, 12117: 1_500
    })
    for (const id of Object.keys(CHOSEN)) expect(priceToBuy(debugGame(), data, Number(id))).toBe(tuned[Number(id)])
    // Drop-only: Yggdrasil Berry, Yggdrasil Seed, Royal Jelly.
    for (const id of [607, 608, 526]) expect(priceToBuy(debugGame(), data, id)).toBeUndefined()
  })

  it("stands beside every town's Tool Dealer, and the buy command can use it", () => {
    expect(restockShops(data, 'izlude')).toEqual([...townShops(data, 'izlude'), SUPPLY_SHOP])
    expect(priceToBuy(debugGame(), data, 716)).toBe(600)
    expect(itemsOnSale(data)).toContain(BOTTLE_GRENADE)
  })
})

describe('restocking catalysts', () => {
  it('a party whose Wizard runs out of Blue Gemstones returns to town and comes back with the set amount', () => {
    const safetyWall = skillId(data, 'MG_SAFETYWALL')
    const wizard: Build = { job: 'Wizard', baseLevel: 70, jobLevel: 40, stats: { int: 70, dex: 50, vit: 30 }, skills: { MG_SAFETYWALL: 1 }, carried: { Blue_Gemstone: 1 } }
    let start = farming(wizard, [{ itemId: BLUE_GEMSTONE, amount: 5 }], 'gef_fild07', 10_000)
    start = play(start, data, { kind: 'setSkillRules', characterId: 'c1', rules: [{ id: 'r1', when: { kind: 'always' }, then: { kind: 'skill', skillId: safetyWall, level: 1 } }] })
    expect(townOf(data, 'gef_fild07')).toBe('geffen')

    const out = until(start, 'travelling')
    expect(of(out.events, 'skillUsed').some((e) => e.skillId === safetyWall)).toBe(true)
    expect(characterIn(out.state, 'c1').carried[BLUE_GEMSTONE] ?? 0).toBe(0)
    expect(of(out.events, 'travelStarted')[0]).toMatchObject({ to: 'town', reason: 'restock' })

    const back = until(out.state, 'fighting')
    expect(of(back.events, 'restocked')[0]).toMatchObject({ town: 'geffen', bought: [{ characterId: 'c1', itemId: BLUE_GEMSTONE, fromStorage: 0, fromShop: 5 }], zenySpent: 3_000 })
    expect(characterIn(back.state, 'c1').carried[BLUE_GEMSTONE]).toBe(5)
    expect(party(back.state).location).toBe('gef_fild07')
  })

  it("a Creator's restock buys Bottle Grenades and Acid Bottles from the supply shop at the tuned price", () => {
    const creator: Build = { job: 'Creator', baseLevel: 70, jobLevel: 40, stats: { str: 50, vit: 40, dex: 30 } }
    const start = farming(creator, [{ itemId: BOTTLE_GRENADE, amount: 10 }, { itemId: ACID_BOTTLE, amount: 5 }], 'prt_fild08', 100_000)
    const served = until(until(start, 'restocking').state, 'travelling')
    expect(of(served.events, 'restocked')[0]).toMatchObject({
      town: 'izlude',
      bought: [
        { characterId: 'c1', itemId: BOTTLE_GRENADE, fromStorage: 0, fromShop: 10 },
        { characterId: 'c1', itemId: ACID_BOTTLE, fromStorage: 0, fromShop: 5 }
      ],
      zenySpent: 15 * 2_000
    })
    expect(characterIn(served.state, 'c1').carried).toMatchObject({ [BOTTLE_GRENADE]: 10, [ACID_BOTTLE]: 5 })
    expect(served.state.account.zeny).toBe(100_000 - 30_000)
  })
})
