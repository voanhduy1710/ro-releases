import { describe, expect, it } from 'vitest'
import { MAP_CORNER, faceAt, memberHomes, monsterSlots, overlapShare, stageFrame, type Box } from './fight-layout.ts'
import { SCENE_HEIGHT } from './scene-layout.ts'

const WIDTHS = [320, 360, 450]
const roles = (count: number, ranged: (at: number) => boolean) => Array.from({ length: count }, (_, at) => ranged(at))

function worstOverlap(list: Box[]): number {
  let worst = 0
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) worst = Math.max(worst, overlapShare(list[i]!, list[j]!))
  return worst
}

describe('memberHomes: the party stands on the left', () => {
  it('keeps 1 to 12 members in the left part of the picture, with no two faces over each other', () => {
    for (const width of WIDTHS) for (let count = 1; count <= 12; count++) for (const ranged of [() => true, () => false, (at: number) => at % 2 === 0]) {
      const homes = memberHomes(roles(count, ranged), width)
      const where = `${count} members at ${width}`
      expect(homes, where).toHaveLength(count)
      for (const { x, y } of homes) {
        expect(x - 17, where).toBeGreaterThanOrEqual(0)
        expect(x, where).toBeLessThanOrEqual(width * 0.55)
        expect(y, where).toBeLessThanOrEqual(SCENE_HEIGHT - 12)
        expect(y - 97, where).toBeGreaterThanOrEqual(0)
      }
      expect(worstOverlap(homes.map(faceAt)), where).toBe(0)
    }
  })

  it('leaves the corner of the small map free: no face and no bar behind it', () => {
    for (const width of WIDTHS) for (let count = 1; count <= 12; count++) for (const { x, y } of memberHomes(roles(count, () => false), width)) {
      const clear = x - 12 >= MAP_CORNER.width || y - 97 >= MAP_CORNER.height
      expect(clear, `${count} members at ${width}: ${x},${y}`).toBe(true)
    }
  })

  it('puts ranged members behind the melee ones', () => {
    const homes = memberHomes([true, false, false, true], 360)
    expect(Math.max(homes[0]!.x, homes[3]!.x)).toBeLessThan(Math.min(homes[1]!.x, homes[2]!.x))
  })

  it('stays together in the middle of a wide window instead of spreading to its edges', () => {
    expect(stageFrame(900)).toEqual({ left: 210, width: 480 })
    expect(memberHomes([false], 900)[0]!.x).toBeGreaterThan(210)
  })
})

describe('monsterSlots: the monsters stand on the right', () => {
  it('gives a monster the same place however many come after it', () => {
    for (const width of WIDTHS) for (let count = 1; count <= 12; count++) expect(monsterSlots(12, width).slice(0, count)).toEqual(monsterSlots(count, width))
  })

  it('keeps every place inside the picture, right of the middle, and no two the same', () => {
    for (const width of WIDTHS) {
      const slots = monsterSlots(12, width)
      for (const { x, y } of slots) {
        expect(x).toBeGreaterThan(width / 2)
        expect(x).toBeLessThanOrEqual(width - 16)
        expect(y).toBeLessThanOrEqual(SCENE_HEIGHT - 12)
        expect(y).toBeGreaterThanOrEqual(100)
      }
      expect(new Set(slots.map(({ x, y }) => `${x},${y}`)).size).toBe(12)
    }
  })
})
