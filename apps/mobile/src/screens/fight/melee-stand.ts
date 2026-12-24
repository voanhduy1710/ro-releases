import { type SpriteMotion, coordinateAt } from '../../render/scene-motion.ts'
import type { Spot } from './fight-layout.ts'

/**
 * How a party member gets to its place in the Fight scene (`stage.ts` says which), display only. A melee attacker walks
 * up once and then plays every attack in place, as in RO; ranged attackers and casters stay home. Before
 * 2026-12-11 every melee swing ran ~155 px from home to the monster and back in 65-160 ms, which read as a jump.
 */

/** A member's spot and the walk that is taking it there, if one is still going. */
export interface Placement {
  stand: Spot
  motion?: SpriteMotion
}

/** Walking pace on screen, points per ms (a little brisker than RO's 150 ms a cell at this zoom). */
export const WALK_PX_PER_MS = 0.35
/** Where the placement draws the member at `nowMs` (the same sum `SpriteCanvas` does). */
export function drawnSpot(placed: Placement, nowMs: number): Spot {
  const motion = placed.motion
  if (motion === undefined) return placed.stand
  return {
    x: coordinateAt(placed.stand.x, motion.fromX, motion.targetX, motion, nowMs),
    y: coordinateAt(placed.stand.y, motion.fromY, motion.targetY, motion, nowMs)
  }
}

/**
 * The next placement for a member that should stand at `stand`. Same spot: the walk still going is kept, a finished
 * one is dropped (the member faces its target again). A new spot: a walk at `pace` from where it is drawn
 * now, so a change of target never jumps. The first placement, and any with reduce animations, has no walk.
 */
export function placeMember(previous: Placement | undefined, { x, y }: Spot, nowMs: number, reduce: boolean, pace = WALK_PX_PER_MS): Placement {
  const stand = { x, y }
  if (previous === undefined || reduce) return { stand }
  if (previous.stand.x === stand.x && previous.stand.y === stand.y) {
    return previous.motion !== undefined && previous.motion.untilMs > nowMs ? previous : { stand }
  }
  const from = drawnSpot(previous, nowMs)
  const distance = Math.hypot(stand.x - from.x, stand.y - from.y)
  if (distance < 0.5) return { stand }
  const arriveAtMs = nowMs + Math.ceil(distance / pace)
  return {
    stand,
    motion: { startedAtMs: nowMs, attackAtMs: arriveAtMs, returnAtMs: arriveAtMs, untilMs: arriveAtMs, fromX: from.x, fromY: from.y, targetX: stand.x, targetY: stand.y }
  }
}
