import { type SpriteMotion, coordinateAt } from '../../render/scene-motion.ts'

/**
 * Where a party member stands in the Fight scene, display only. A melee attacker walks up once and then stands next
 * to its target and plays every attack in place, as in RO; ranged attackers and casters stay home. Before
 * 2026-12-11 every melee swing ran ~155 px from home to the monster and back in 65-160 ms, which read as a jump.
 */

export interface Spot {
  x: number
  y: number
}

/** A member's spot and the walk that is taking it there, if one is still going. */
export interface Placement {
  stand: Spot
  motion?: SpriteMotion
}

/** Walking pace on screen, points per ms (a little brisker than RO's 150 ms a cell at this zoom). */
export const WALK_PX_PER_MS = 0.35
/** A melee attacker stands this far to the side of its target's feet... */
const BESIDE_X = 22
/** ...and this far in front of it (lower on screen, so it is drawn over the monster, seen from behind). */
const IN_FRONT_Y = 24
/** Each further pair of melee attackers on the same target stands this much further out. */
const CROWD_X = 8
const CROWD_Y = 10

/**
 * The spot next to `target` for the `order`-th melee attacker on it (0 first). The first takes the side its home is
 * on, the second the other side, then the next pair a little further out.
 */
export function meleeSpot(target: Spot, home: Spot, order: number): Spot {
  const homeSide = home.x > target.x ? 1 : -1
  const side = order % 2 === 0 ? homeSide : -homeSide
  const ring = Math.floor(order / 2)
  return { x: target.x + side * (BESIDE_X + ring * CROWD_X), y: target.y + IN_FRONT_Y + ring * CROWD_Y }
}

/**
 * Where a member should stand now. `target` is its melee spot when it is a melee attacker with a living target on
 * screen. Between targets it keeps where it stood; a fallen member lies where it fell; with no fight (or with reduce
 * animations, as before) it stands home.
 */
export function standSpot(input: { home: Spot; target: Spot | undefined; previous?: Spot | undefined; fighting: boolean; dead: boolean; reduce: boolean }): Spot {
  if (input.reduce) return input.home
  if (input.dead) return input.previous ?? input.home
  if (!input.fighting) return input.home
  return input.target ?? input.previous ?? input.home
}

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
 * one is dropped (the member faces the monsters again). A new spot: a walk at `WALK_PX_PER_MS` from where it is drawn
 * now, so a change of target never jumps. The first placement, and any with reduce animations, has no walk.
 */
export function placeMember(previous: Placement | undefined, stand: Spot, nowMs: number, reduce: boolean): Placement {
  if (previous === undefined || reduce) return { stand }
  if (previous.stand.x === stand.x && previous.stand.y === stand.y) {
    return previous.motion !== undefined && previous.motion.untilMs > nowMs ? previous : { stand }
  }
  const from = drawnSpot(previous, nowMs)
  const distance = Math.hypot(stand.x - from.x, stand.y - from.y)
  if (distance < 0.5) return { stand }
  const arriveAtMs = nowMs + Math.ceil(distance / WALK_PX_PER_MS)
  return {
    stand,
    motion: { startedAtMs: nowMs, attackAtMs: arriveAtMs, returnAtMs: arriveAtMs, untilMs: arriveAtMs, fromX: from.x, fromY: from.y, targetX: stand.x, targetY: stand.y }
  }
}
