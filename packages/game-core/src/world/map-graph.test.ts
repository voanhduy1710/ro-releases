import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { hopsBetween, shortestRoute, travelMs } from './map-graph.ts'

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
