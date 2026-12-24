import { describe, expect, it } from 'vitest'
import { WALK_PX_PER_MS, drawnSpot, placeMember } from './melee-stand.ts'

const home = { x: 72, y: 214 }

/** Where the member is drawn at `nowMs`, the way SpriteCanvas does it. */
const drawnAt = drawnSpot

describe('placeMember', () => {
  const target = { x: 184, y: 200 }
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
    const other = { x: 242, y: 136 }
    const turned = placeMember(walking, other, 100, false)
    expect(drawnAt(turned, 100).x).toBeCloseTo(midway.x)
    expect(drawnAt(turned, 100).y).toBeCloseTo(midway.y)
  })
  it('places without motion the first time and with reduce animations', () => {
    expect(placeMember(undefined, target, 0, false)).toEqual({ stand: target })
    expect(placeMember({ stand: home }, target, 0, true)).toEqual({ stand: target })
  })
})
