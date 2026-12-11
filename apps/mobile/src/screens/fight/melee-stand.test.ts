import { describe, expect, it } from 'vitest'
import { coordinateAt } from '../../render/scene-motion.ts'
import { MONSTER_BOX } from './fight-layout.ts'
import { WALK_PX_PER_MS, meleeSpot, placeMember, standSpot } from './melee-stand.ts'

const home = { x: 180, y: 282 }
const monster = { x: 180, y: 106 }

/** Where the member is drawn at `nowMs`, the way SpriteCanvas does it. */
function drawnAt(placed: ReturnType<typeof placeMember>, nowMs: number): { x: number; y: number } {
  const motion = placed.motion
  if (motion === undefined) return placed.stand
  return {
    x: coordinateAt(placed.stand.x, motion.fromX, motion.targetX, motion, nowMs),
    y: coordinateAt(placed.stand.y, motion.fromY, motion.targetY, motion, nowMs)
  }
}

describe('meleeSpot', () => {
  it('stands within one cell of the edge of the target, in front of it', () => {
    const spot = meleeSpot(monster, home, 0)
    expect(Math.abs(spot.x - monster.x) - MONSTER_BOX.width / 2).toBeLessThanOrEqual(12)
    expect(spot.y - monster.y).toBeGreaterThan(0)
    expect(spot.y - monster.y).toBeLessThanOrEqual(32)
  })
  it('takes the side of its home, and a second melee on the same target takes the other side', () => {
    expect(meleeSpot(monster, { x: 300, y: 282 }, 0).x).toBeGreaterThan(monster.x)
    expect(meleeSpot(monster, { x: 60, y: 282 }, 0).x).toBeLessThan(monster.x)
    const first = meleeSpot(monster, home, 0)
    const second = meleeSpot(monster, home, 1)
    expect(Math.sign(second.x - monster.x)).toBe(-Math.sign(first.x - monster.x))
  })
})

describe('standSpot', () => {
  const target = meleeSpot(monster, home, 0)
  it('a melee in a fight stands at its target; ranged and casters stay home', () => {
    expect(standSpot({ home, target, fighting: true, dead: false, reduce: false })).toEqual(target)
    expect(standSpot({ home, target: undefined, fighting: true, dead: false, reduce: false })).toEqual(home)
  })
  it('stays where it stood between targets, and goes home when the fight is over', () => {
    expect(standSpot({ home, target: undefined, previous: target, fighting: true, dead: false, reduce: false })).toEqual(target)
    expect(standSpot({ home, target: undefined, previous: target, fighting: false, dead: false, reduce: false })).toEqual(home)
  })
  it('a fallen member lies where it fell', () => {
    expect(standSpot({ home, target: undefined, previous: target, fighting: false, dead: true, reduce: false })).toEqual(target)
  })
  it('reduce animations keeps everyone home, as before', () => {
    expect(standSpot({ home, target, previous: target, fighting: true, dead: false, reduce: true })).toEqual(home)
  })
})

describe('placeMember', () => {
  const target = meleeSpot(monster, home, 0)
  it('walks to the target at a walking pace, with no jump on the way or at arrival', () => {
    const placed = placeMember(undefined, home, 1000, false)
    const walking = placeMember(placed, target, 1000, false)
    const motion = walking.motion!
    expect(motion).toBeDefined()
    let last = drawnAt(walking, 1000)
    expect(last).toEqual(home)
    for (let now = 1000; now <= motion.untilMs + 500; now += 16) {
      const here = drawnAt(walking, now)
      expect(Math.hypot(here.x - last.x, here.y - last.y)).toBeLessThanOrEqual(WALK_PX_PER_MS * 16 + 0.5)
      last = here
    }
    expect(drawnAt(walking, motion.attackAtMs)).toEqual(target)
    expect(drawnAt(walking, motion.untilMs + 5000)).toEqual(target)
  })
  it('attacks in place: a second swing at the same target adds no motion', () => {
    const at = placeMember(placeMember(undefined, home, 0, false), target, 0, false)
    const again = placeMember(at, target, 5000, false)
    expect(again.motion).toBeUndefined()
    expect(again.stand).toEqual(target)
  })
  it('keeps a walk that is still on its way, and turns a new target from where it is now', () => {
    const walking = placeMember(placeMember(undefined, home, 0, false), target, 0, false)
    expect(placeMember(walking, target, 100, false)).toBe(walking)
    const midway = drawnAt(walking, 100)
    const other = { x: 90, y: 130 }
    const turned = placeMember(walking, other, 100, false)
    expect(drawnAt(turned, 100).x).toBeCloseTo(midway.x)
    expect(drawnAt(turned, 100).y).toBeCloseTo(midway.y)
  })
  it('places without motion the first time and with reduce animations', () => {
    expect(placeMember(undefined, target, 0, false)).toEqual({ stand: target })
    expect(placeMember({ stand: home }, target, 0, true)).toEqual({ stand: target })
  })
})
