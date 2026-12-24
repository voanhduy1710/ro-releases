import { type Box, type Spot, faceAt, memberHomes, monsterSlots, overlapShare } from './fight-layout.ts'

/**
 * Who stands where in the Fight scene, display only. Owner's rule (answer 1 of the plan, 2026-12-23): a melee fighter
 * stands next to its target, feet within about one body width, and swings there; no jumping, no swing across the
 * picture. It stands on the party's side of the target; several fighters on one monster spread around it. Archers and
 * casters keep their place. Pure: the same input gives the same places, and someone who still stands right is left
 * alone, so the picture stays calm.
 */

export interface StageMember {
  id: string
  /** Archers and casters: they keep their place. */
  ranged: boolean
  /** The monster it hits; one that is not in the picture (any more) counts as none. */
  targetId: string | null
  dead: boolean
  /** Its swing is still playing (or waits for it to arrive): it finishes the blow beside a monster that is falling. */
  striking?: boolean
}

export interface StageMonster {
  id: string
  living: boolean
  /** Dead, and its fall is still in the picture. */
  falling?: boolean
}

export interface StageInput {
  width: number
  height: number
  /** The party is in a fight or between two on the same map. */
  fighting: boolean
  members: readonly StageMember[]
  monsters: readonly StageMonster[]
  /** Where everyone stood, by id. */
  before: { members: ReadonlyMap<string, Spot>; monsters: ReadonlyMap<string, Spot> }
}

export type MemberStand = Spot & { facesLeft: boolean }
export type MonsterStand = Spot & { facesRight: boolean }

export interface Stage {
  members: Map<string, MemberStand>
  monsters: Map<string, MonsterStand>
}

/** Feet of a fighter beside the feet of its target: about one body. */
const BESIDE = 46
/** A second ring, for the fifth and later fighters on one monster. */
const OUTER = 62
/** Places around a target, best first, as shares of the distance across and points down. */
const AROUND: readonly (readonly [number, number])[] = [
  [-1, 4], [-0.74, 34], [-0.74, -28], [-0.2, 44], [-0.2, -40], [0.74, 34], [0.74, -28], [1, 4]
]
/** The feet of a member stay this far inside the picture: half a body to the sides, head and bars above. */
const MEMBER_EDGE = { side: 18, top: 98, bottom: 12 }

const clamp = (value: number, low: number, high: number): number => Math.max(low, Math.min(high, value))

function insideForMember(spot: Spot, width: number, height: number): Spot {
  return { x: clamp(spot.x, MEMBER_EDGE.side, width - MEMBER_EDGE.side), y: clamp(spot.y, MEMBER_EDGE.top, height - MEMBER_EDGE.bottom) }
}

/** Whether feet at `spot` are next to a target standing at `target`. */
export function isBeside(spot: Spot, target: Spot): boolean {
  return Math.abs(spot.x - target.x) <= OUTER + 2 && Math.abs(spot.y - target.y) <= 52
}

/** The body of a member below its face, which hides the face of whoever stands behind it. */
const bodyAt = ({ x, y }: Spot): Box => ({ left: x - 17, top: y - 54, width: 34, height: 54 })

/** How bad it is to stand at `spot` with the others where they are: covered faces first, then covered bodies. */
function crowding(spot: Spot, others: readonly Spot[]): number {
  let cost = 0
  for (const other of others) {
    cost += 400 * overlapShare(faceAt(spot), faceAt(other))
    const [front, behind] = spot.y >= other.y ? [spot, other] : [other, spot]
    cost += 60 * overlapShare(bodyAt(front), faceAt(behind)) + 25 * overlapShare(bodyAt(spot), bodyAt(other))
    if (Math.hypot(spot.x - other.x, spot.y - other.y) < 14) cost += 400
  }
  return cost
}

/** The best free place around `target`. */
function placeBeside(target: Spot, others: readonly Spot[], width: number, height: number): Spot {
  let best: Spot | null = null
  let bestCost = Infinity
  for (const [ring, distance] of [BESIDE, OUTER].entries()) {
    AROUND.forEach(([across, down], at) => {
      const spot = insideForMember({ x: Math.round(target.x + across * distance), y: Math.round(target.y + down * (distance / BESIDE > 1 ? 1.15 : 1)) }, width, height)
      const cost = crowding(spot, others) + at * 3 + ring * 30
      if (cost < bestCost) [best, bestCost] = [spot, cost]
    })
  }
  return best!
}

export function arrangeFight({ width, height, fighting, members, monsters, before }: StageInput): Stage {
  const homes = memberHomes(members.map((one) => one.ranged), width)
  const slots = monsterSlots(monsters.length, width)
  const monsterStands = new Map<string, MonsterStand>()
  monsters.forEach((one, at) => monsterStands.set(one.id, { ...(before.monsters.get(one.id) ?? slots[at]!), facesRight: false }))

  const stands = new Map<string, MemberStand>()
  const seat = (id: string, spot: Spot, facesLeft = false): void => { stands.set(id, { x: spot.x, y: spot.y, facesLeft }) }
  const firstLiving = monsters.find((one) => one.living)
  // Without a living target (before its first blow, after a kill) a fighter goes to the first living monster.
  const targetOf = (member: StageMember): MonsterStand | undefined => {
    const own = monsters.find((one) => one.id === member.targetId)
    const target = own !== undefined && (own.living || (own.falling === true && member.striking === true)) ? own : firstLiving
    return target === undefined ? undefined : monsterStands.get(target.id)
  }
  const walkers: { member: StageMember; target: MonsterStand }[] = []
  // First everyone whose place does not depend on the others.
  members.forEach((member, at) => {
    const previous = before.members.get(member.id)
    const target = fighting && !member.dead && !member.ranged ? targetOf(member) : undefined
    if (target !== undefined) walkers.push({ member, target })
    else if (member.dead || (fighting && !member.ranged)) seat(member.id, previous ?? homes[at]!)
    else seat(member.id, homes[at]!)
  })
  const near = (previous: Spot | undefined, target: Spot): previous is Spot => previous !== undefined && isBeside(previous, target)
  const standing = (): Spot[] => members.filter((one) => !one.dead && stands.has(one.id)).map((one) => stands.get(one.id)!)
  const look = (id: string, spot: Spot, target: Spot): void => seat(id, spot, spot.x > target.x)
  // Then those who still stand next to their target, then those who have to walk.
  const moving = walkers.filter(({ member, target }) => {
    const previous = before.members.get(member.id)
    if (!near(previous, target) || crowding(previous, standing()) >= 100) return true
    look(member.id, previous, target)
    return false
  })
  for (const { member, target } of moving) look(member.id, placeBeside(target, standing(), width, height), target)
  return { members: stands, monsters: monsterStands }
}
