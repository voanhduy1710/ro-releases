import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import type { GameData } from '../data/game-data.ts'
import { hopsBetween, planRoute, routeCost, shortestRoute, travelMs } from './map-graph.ts'

const data = loadTestData()

describe('shortestRoute on the real warps', () => {
  it('leaves the start out and ends with the goal', () => {
    expect(shortestRoute(data, 'prontera', 'prt_fild08')).toEqual(['prt_fild08'])
    expect(shortestRoute(data, 'payon', 'pay_dun00')).toEqual(['pay_arche', 'pay_dun00'])
  })

  it('finds the Sphinx 9 maps from Prontera', () => {
    const route = shortestRoute(data, 'prontera', 'in_sphinx4')
    expect(route).toHaveLength(9)
    expect(route?.at(-1)).toBe('in_sphinx4')
    expect(route).not.toContain('prontera')
    expect(hopsBetween(data, 'prontera', 'in_sphinx4')).toBe(9)
  })

  it('gives the same route every time it is asked', () => {
    expect(shortestRoute(data, 'prontera', 'in_sphinx4')).toEqual(shortestRoute(data, 'prontera', 'in_sphinx4'))
  })

  it('gives an empty route to the map itself, and none to an unknown map or one no warp leads to', () => {
    expect(shortestRoute(data, 'prontera', 'prontera')).toEqual([])
    expect(shortestRoute(data, 'prontera', 'nowhere')).toBeNull()
    expect(shortestRoute(data, 'nowhere', 'prontera')).toBeNull()
    // Byalan is reached by ship from Izlude; the ship is not in warps.json.
    expect(shortestRoute(data, 'prontera', 'iz_dun00')).toBeNull()
    expect(hopsBetween(data, 'prontera', 'iz_dun00')).toBeNull()
  })

  it('follows warps one way only: Thanatos Tower can be entered from Juno and not left', () => {
    expect(shortestRoute(data, 'yuno', 'tha_t05')).not.toBeNull()
    expect(shortestRoute(data, 'tha_t05', 'yuno')).toBeNull()
  })
})

describe('travelMs', () => {
  it('is 2 minutes for every map of the route', () => {
    expect(travelMs(shortestRoute(data, 'prontera', 'prt_fild08') ?? [])).toBe(120_000)
    expect(travelMs(shortestRoute(data, 'prontera', 'in_sphinx4') ?? [])).toBe(1_080_000)
    expect(travelMs([])).toBe(0)
  })
})

describe('Kafra connections', () => {
  const kafra = (zeny: number, members = 1) => ({ kafra: true, zeny, members })

  it('has the Kafra edges of Prontera with the reference prices', () => {
    const edges = data.warpsFrom('prontera').filter((w) => w.via === 'kafra')
    expect(edges.map((w) => [w.toMap, w.price])).toEqual([
      ['izlude', 600], ['geffen', 1200], ['payon', 1200], ['morocc', 1200], ['gef_fild10', 1700], ['alberta', 1800]
    ])
  })

  it('without options, or with Kafra off, routes are walked as before and cost nothing', () => {
    expect(shortestRoute(data, 'prontera', 'geffen')).toHaveLength(4)
    expect(shortestRoute(data, 'prontera', 'geffen', { kafra: false, zeny: 1_000_000, members: 1 })).toEqual(shortestRoute(data, 'prontera', 'geffen'))
    expect(planRoute(data, 'prontera', 'geffen')?.cost).toBe(0)
  })

  it('takes prontera to geffen in 1 map with Kafra for 1,200 zeny', () => {
    const plan = planRoute(data, 'prontera', 'geffen', kafra(5_000))
    const route = plan?.route
    expect(plan).toEqual({ route: ['geffen'], cost: 1200 })
    expect(travelMs(route ?? [])).toBe(120_000)
  })

  it('does not take the Kafra when the whole route cannot be paid: 5 members with 5,000 zeny need 6,000', () => {
    const poor = planRoute(data, 'prontera', 'geffen', kafra(5_000, 5))
    expect(poor?.route).toHaveLength(4)
    expect(poor?.cost).toBe(0)
    expect(planRoute(data, 'prontera', 'geffen', kafra(6_000, 5))).toEqual({ route: ['geffen'], cost: 6000 })
  })

  it('reaches the Orc Dungeon faster with Kafra than on foot', () => {
    const onFoot = shortestRoute(data, 'prontera', 'orcsdun01')
    const paid = planRoute(data, 'prontera', 'orcsdun01', kafra(1_000_000))
    expect(onFoot).toHaveLength(7)
    expect(paid).toEqual({ route: ['gef_fild10', 'in_orcs01', 'orcsdun01'], cost: 1700 })
  })

  it('walks when walking is as short: Izlude is one map on foot and 600 zeny by Kafra', () => {
    expect(planRoute(data, 'prontera', 'izlude', kafra(1_000_000))).toEqual({ route: ['izlude'], cost: 0 })
  })

  it('the cheapest of equal-length Kafra routes wins', () => {
    // Mjolnir Dead Pit is 6 maps on foot and 2 by Kafra: Geffen (1,200) then the pit (1,700).
    expect(planRoute(data, 'prontera', 'mjolnir_02', kafra(1_000_000))).toEqual({ route: ['geffen', 'mjolnir_02'], cost: 2900 })
  })

  it('a route that cannot be paid for is not offered even when it is the only short one', () => {
    expect(shortestRoute(data, 'prontera', 'mjolnir_02', kafra(1_000))?.length).toBeGreaterThan(2)
  })
})

describe('planRoute', () => {
  const kafra = (zeny: number, members = 1) => ({ kafra: true, zeny, members })

  /** A tiny world of Kafra edges only: [from, to, price]. */
  const fake = (edges: [string, string, number][]): GameData => {
    const names = [...new Set(edges.flatMap(([a, b]) => [a, b]))]
    return {
      maps: () => names.map((name) => ({ name })),
      map: (name: string) => (names.includes(name) ? { name } : undefined),
      warpsFrom: (name: string) => edges.filter(([a]) => a === name).map(([, toMap, price]) => ({ toMap, via: 'kafra', price }))
    } as unknown as GameData
  }

  it('returns the cheaper of two equal-length Kafra routes even when it is found second', () => {
    // b comes before c alphabetically, so the dear way through b is found first.
    const world = fake([['a', 'b', 500], ['a', 'c', 100], ['b', 'd', 100], ['c', 'd', 100]])
    expect(planRoute(world, 'a', 'd', kafra(10_000))).toEqual({ route: ['c', 'd'], cost: 200 })
  })

  it('takes a mixed route (Kafra, then walking) when the zeny limit rules out the pure Kafra route', () => {
    expect(planRoute(data, 'prontera', 'gef_fild10', kafra(1_700))).toEqual({ route: ['gef_fild10'], cost: 1700 })
    expect(planRoute(data, 'prontera', 'gef_fild10', kafra(1_699))).toEqual({ route: ['geffen', 'gef_fild09', 'gef_fild10'], cost: 1200 })
  })

  it('keeps its cost when the route is copied', () => {
    const plan = planRoute(data, 'prontera', 'geffen', kafra(5_000))
    const copy = [...(plan?.route ?? [])]
    expect(copy).toEqual(['geffen'])
    expect(plan?.cost).toBe(1200)
  })

  it('routeCost recomputes the price from the route, members included', () => {
    expect(routeCost(data, 'prontera', ['geffen', 'gef_fild09', 'gef_fild10'], 3)).toBe(3600)
    expect(routeCost(data, 'prontera', ['prt_fild08'], 3)).toBe(0)
    expect(routeCost(data, 'prontera', [], 3)).toBe(0)
  })

  it('walks only for members that are NaN or below 1, and for a zeny that is NaN or negative', () => {
    const walked = shortestRoute(data, 'prontera', 'geffen')
    for (const options of [kafra(5_000, NaN), kafra(5_000, 0), kafra(NaN), kafra(-1)]) {
      expect(planRoute(data, 'prontera', 'geffen', options)).toEqual({ route: walked, cost: 0 })
    }
  })
})
