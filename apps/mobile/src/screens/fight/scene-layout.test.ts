import { describe, expect, it } from 'vitest'
import { backgroundFor, memberSpots, monsterSpots } from './scene-layout.ts'

describe('scene layout', () => {
  it('puts one member in the middle at the bottom and a second row of members to the sides', () => {
    expect(memberSpots(1, 412, 296)).toEqual([{ x: 206, y: 282 }])
    expect(memberSpots(3, 400, 296).map((spot) => spot.x)).toEqual([100, 200, 300])
  })

  it('spreads monsters across the width, staggered in depth', () => {
    const spots = monsterSpots(3, 400)
    expect(spots.map((spot) => spot.x)).toEqual([100, 200, 300])
    expect(spots[0]?.y).toBeGreaterThan(spots[1]?.y ?? 0)
    expect(monsterSpots(0, 400)).toEqual([])
  })

  it('colours the background by kind of map', () => {
    expect(backgroundFor('prt_fild08', false)).toBe('#6fa84a')
    expect(backgroundFor('pay_dun00', false)).toBe('#7d8088')
    expect(backgroundFor('prontera', true)).toBe('#cdb98a')
  })
})
