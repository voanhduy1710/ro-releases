import { describe, expect, it } from 'vitest'
import { boxAt, crowdScale, fightLayout, monsterNameWidth, MEMBER_BOX, MONSTER_BOX, overlapShare, type Box } from './fight-layout.ts'
import { SCENE_HEIGHT, memberSpots, monsterSpots } from './scene-layout.ts'

/** Every sprite box of a fight, by side. */
function boxes(members: number, monsters: number, width: number, height: number): { players: Box[]; monsters: Box[] } {
  const layout = fightLayout(members, monsters, width, height)
  return { players: layout.players.map((slot) => boxAt(slot, MEMBER_BOX)), monsters: layout.monsters.map((slot) => boxAt(slot, MONSTER_BOX)) }
}

function worstOverlap(list: Box[]): number {
  let worst = 0
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) worst = Math.max(worst, overlapShare(list[i]!, list[j]!))
  return worst
}

function worstBetween(a: Box[], b: Box[]): number {
  let worst = 0
  for (const one of a) for (const other of b) worst = Math.max(worst, overlapShare(one, other))
  return worst
}

const inside = (box: Box, width: number, height: number): boolean =>
  box.left >= 0 && box.left + box.width <= width && box.top >= 0 && box.top + box.height <= height

describe('fightLayout (stage 4 Task 9), checked on the real sprite boxes', () => {
  it('places 12 against 12 in a 360 x 420 area: 24 slots inside it, no two sprites of a side sharing more than 20%', () => {
    const { players, monsters } = boxes(12, 12, 360, 420)
    expect(players.length + monsters.length).toBe(24)
    for (const box of [...players, ...monsters]) expect(inside(box, 360, 420)).toBe(true)
    expect(worstOverlap(players)).toBeLessThanOrEqual(0.2)
    expect(worstOverlap(monsters)).toBeLessThanOrEqual(0.2)
    expect(worstBetween(players, monsters)).toBe(0)
  })

  it('holds for every crowd in the real scene (phone width x SCENE_HEIGHT): sides apart, never more than 20% within a side', () => {
    for (const width of [320, 360, 412]) {
      for (let members = 1; members <= 12; members++) {
        for (const monsters of [1, 3, 5, 6, 7, 9, 12, 16]) {
          const { players, monsters: mobs } = boxes(members, monsters, width, SCENE_HEIGHT)
          const where = `${members} v ${monsters} at ${width}`
          for (const box of [...players, ...mobs]) expect(inside(box, width, SCENE_HEIGHT), where).toBe(true)
          expect(worstOverlap(players), where).toBeLessThanOrEqual(0.2)
          expect(worstOverlap(mobs), where).toBeLessThanOrEqual(0.2)
          expect(worstBetween(players, mobs), where).toBeLessThanOrEqual(0.02)
        }
      }
    }
  })

  it('never makes a third row: 16 monsters stand in two rows, staggered', () => {
    const { monsters } = fightLayout(1, 16, 360, SCENE_HEIGHT)
    const rows = new Set(monsters.map((slot) => Math.round(slot.y / 20)))
    expect(rows.size).toBeLessThanOrEqual(4) // two rows, each with its small stagger
    expect(new Set(monsters.map((slot) => slot.y)).size).toBeGreaterThan(2)
  })

  it('draws every crowd at the client pixel size, so nearest sampling never drops pixel rows', () => {
    expect([1, 4, 5, 6, 7, 12].map(crowdScale)).toEqual([1, 1, 1, 1, 1, 1])
    for (const count of [1, 6, 7, 12, 16]) {
      const layout = fightLayout(12, count, 360, SCENE_HEIGHT)
      expect([...layout.players, ...layout.monsters].every((slot) => slot.scale === 1)).toBe(true)
    }
  })

  it('keeps the stage 3 places for a small fight', () => {
    const { players, monsters } = fightLayout(3, 3, 400, 296)
    expect(players.map(({ x, y }) => ({ x, y }))).toEqual(memberSpots(3, 400, 296))
    expect(monsters.map(({ x, y }) => ({ x, y }))).toEqual(monsterSpots(3, 400))
  })
})

describe('monsterNameWidth', () => {
  it('is the room one monster has along its row', () => {
    expect(monsterNameWidth(1, 360)).toBe(180)
    expect(monsterNameWidth(3, 360)).toBe(90)
    expect(monsterNameWidth(12, 360)).toBe(360 / 7)
    expect(monsterNameWidth(0, 360)).toBe(360)
  })
})
