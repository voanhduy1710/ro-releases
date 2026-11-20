import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { createRng } from '../rng.ts'
import { hasMonsters, pickMonster } from './crowding.ts'
import { shortestRoute } from './map-graph.ts'
import { farmableMaps, isTown, townOf, towns, townShops, TOWNS_WITHOUT_FLAG } from './town.ts'

const data = loadTestData()
const RED_POTION = 501
const PORING = 1002

const sells = (town: string, itemId: number): boolean =>
  townShops(data, town).some((shop) => shop.items.some((offer) => offer.itemId === itemId))

/**
 * Farmable maps no town with a Tool Dealer has a route to, so a party could not come back to them. Pinned: a new
 * import that changes this list should be looked at. Why each is here is in the stage 3 rules results file.
 */
const NO_TOWN = [
  'alde_dun04', 'arug_dun01', 'gld_dun01', 'gld_dun02', 'gld_dun03', 'gld_dun04', 'iz_dun00', 'iz_dun01', 'iz_dun02',
  'iz_dun03', 'iz_dun04', 'jupe_core', 'new_1-3', 'new_2-3', 'new_3-3', 'new_4-3', 'new_5-3', 'pvp_n_8-1', 'pvp_n_8-2',
  'pvp_n_8-3', 'pvp_n_8-4', 'pvp_n_8-5', 'que_qaru01', 'que_qaru02', 'que_qaru03', 'que_qaru04', 'que_qaru05',
  'que_qsch01', 'que_qsch02', 'que_qsch03', 'que_qsch04', 'que_qsch05', 'schg_dun01', 'sec_in02', 'tur_dun01',
  'tur_dun02', 'tur_dun03', 'tur_dun04', 'tur_dun05', 'xmas_dun01', 'xmas_dun02', 'xmas_fild01'
]

/** Farmable maps that have a town of their own, on an island Prontera has no route to (the ship is not in warps.json). */
const ISLANDS = [
  'ayo_dun01', 'ayo_dun02', 'ayo_fild01', 'ayo_fild02', 'gon_dun01', 'gon_dun02', 'gon_dun03', 'gon_fild01',
  'lou_dun01', 'lou_dun02', 'lou_dun03', 'lou_fild01', 'mosk_dun01', 'mosk_dun02', 'mosk_dun03', 'mosk_fild02', 'mosk_que'
]

describe('the whole lists', () => {
  it('GameData hands out every map and every shop', () => {
    expect(data.maps()).toHaveLength(1_265)
    expect(data.shops()).toHaveLength(186)
  })
})

describe('towns', () => {
  it('are the 22 maps with the town flag and the two of the correction table', () => {
    expect(TOWNS_WITHOUT_FLAG).toEqual(['morocc', 'moscovia'])
    expect(data.maps().filter((map) => map.flags.includes('town'))).toHaveLength(22)
    expect(towns(data)).toHaveLength(24)
    expect(towns(data)).toEqual([...towns(data)].sort())
  })

  it('pins the Morroc exception: morocc has no town flag in this reference, moc_ruins has', () => {
    expect(data.map('morocc')?.flags).not.toContain('town')
    expect(data.map('moc_ruins')?.flags).toContain('town')
    expect(data.map('moscovia')?.flags).not.toContain('town')
    expect(isTown(data, 'morocc')).toBe(true)
    expect(isTown(data, 'moscovia')).toBe(true)
    expect(isTown(data, 'prontera')).toBe(true)
    expect(isTown(data, 'prt_fild08')).toBe(false)
  })

  it('are not farming maps: 343 maps have monsters, 19 of them are towns, 324 can be farmed', () => {
    const withMonsters = data.maps().filter((map) => hasMonsters(data, map.name))
    expect(withMonsters).toHaveLength(343)
    expect(withMonsters.filter((map) => isTown(data, map.name))).toHaveLength(19)
    expect(farmableMaps(data)).toHaveLength(324)
    expect(farmableMaps(data).some((map) => isTown(data, map.name))).toBe(false)
  })
})

describe('townShops', () => {
  it('finds the Tool Dealer of Prontera indoors: Red Potion for 50 zeny, which nobody on the town map sells', () => {
    expect(data.shopsOn('prontera').some((shop) => shop.items.some((offer) => offer.itemId === RED_POTION))).toBe(false)
    const dealer = townShops(data, 'prontera').find((shop) => shop.items.some((offer) => offer.itemId === RED_POTION))
    expect(dealer?.map).toBe('prt_in')
    expect(dealer?.items.find((offer) => offer.itemId === RED_POTION)?.price).toBe(50)
  })

  it('does not borrow the shops of a neighbouring town, or of a house an NPC warps to', () => {
    // moc_ruins is one portal from morocc, and an NPC of morocc warps into a house of Rachel with a Tool Dealer.
    expect(sells('moc_ruins', RED_POTION)).toBe(true)
    expect(sells('morocc', RED_POTION)).toBe(false)
  })
})

describe('townOf', () => {
  it('is the closest town going out from the town; of two equally close the first in the alphabet', () => {
    // Izlude and Prontera both open onto prt_fild08.
    expect(shortestRoute(data, 'izlude', 'prt_fild08')).toHaveLength(1)
    expect(shortestRoute(data, 'prontera', 'prt_fild08')).toHaveLength(1)
    expect(townOf(data, 'prt_fild08')).toBe('izlude')
    expect(townOf(data, 'prt_fild05')).toBe('prontera')
    expect(townOf(data, 'in_sphinx4')).toBe('moc_ruins')
  })

  it('passes over a town without a Tool Dealer: Payon Cave belongs to Payon, not to the Archer Village beside it', () => {
    expect(shortestRoute(data, 'pay_arche', 'pay_dun00')).toHaveLength(1)
    expect(sells('pay_arche', RED_POTION)).toBe(false)
    expect(townOf(data, 'pay_dun00')).toBe('payon')
    expect(townOf(data, 'um_dun01')).toBe('comodo')
  })

  it('covers every farmable map but the pinned ones, and every town it names sells Red Potion', () => {
    const none: string[] = []
    const cannotRestock: string[] = []
    for (const map of farmableMaps(data)) {
      const town = townOf(data, map.name)
      if (town === null) none.push(map.name)
      else if (!sells(town, RED_POTION)) cannotRestock.push(`${map.name} (${town})`)
    }
    expect(cannotRestock).toEqual([])
    expect(none.sort()).toEqual(NO_TOWN)
  })

  it('pins the farmable maps Prontera has no route to: those without a town, and four islands', () => {
    const unreachable = farmableMaps(data).map((map) => map.name).filter((map) => shortestRoute(data, 'prontera', map) === null)
    expect(unreachable.sort()).toEqual([...NO_TOWN, ...ISLANDS].sort())
    expect(unreachable).toHaveLength(59)
    expect(new Set(ISLANDS.map((map) => townOf(data, map)))).toEqual(new Set(['ayothaya', 'gonryun', 'louyang', 'moscovia']))
  })
})

describe('pickMonster on prt_fild08', () => {
  it('meets a Poring in half of 14,000 seeded rolls', () => {
    const rng = createRng(1)
    let porings = 0
    for (let roll = 0; roll < 14_000; roll++) if (pickMonster(data, 'prt_fild08', rng) === PORING) porings++
    expect(porings).toBeGreaterThan(6_700)
    expect(porings).toBeLessThan(7_300)
  })
})
