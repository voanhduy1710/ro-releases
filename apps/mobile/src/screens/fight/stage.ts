import { type Box, type Spot, faceAt, memberHomes, monsterSlots, overlapShare } from './fight-layout.ts'

/**
 * Who stands where in the Fight scene, display only. Owner's rule (answer 1 of the plan, 2026-12-23): a melee fighter
 * stands next to its target, feet within about one body width, and swings there; no jumping, no swing across the
 * picture. It stands on the party's side of the target; several fighters on one monster spread around it. Archers and
 * casters keep their place. Pure: the same input gives the same places, and someone who still stands right is left
 * alone, so the picture stays calm. A monster that fights hand to hand walks up to the member it attacks; one that
 * shoots keeps its distance.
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
  /** It fights hand to hand and can walk. */
  walksUp?: boolean
  /** The member it goes for. */
  targetId?: string | null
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

/** Two monsters nearer than this hide each other. */
const MONSTER_CORE = { width: 36, height: 44 }
const coreAt = ({ x, y }: Spot): Box => ({ left: x - MONSTER_CORE.width / 2, top: y - MONSTER_CORE.height, width: MONSTER_CORE.width, height: MONSTER_CORE.height })
const MONSTER_EDGE = { side: 18, top: 100, bottom: 12 }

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

/** The best free place around `target`; `side` -1 is its left, 1 its right. */
function placeBeside(target: Spot, side: 1 | -1, cost: (spot: Spot) => number, inside: (spot: Spot) => Spot): Spot {
  let best: Spot | null = null
  let bestCost = Infinity
  for (const [ring, distance] of [BESIDE, OUTER].entries()) {
    AROUND.forEach(([across, down], at) => {
      const spot = inside({ x: Math.round(target.x - side * across * distance), y: Math.round(target.y + down * (ring === 0 ? 1 : 1.15)) })
      const here = cost(spot) + at * 3 + ring * 30
      if (here < bestCost) [best, bestCost] = [spot, here]
    })
  }
  return best!
}

export function arrangeFight({ width, height, fighting, members, monsters, before }: StageInput): Stage {
  const homes = memberHomes(members.map((one) => one.ranged), width)
  const memberById = new Map(members.map((one) => [one.id, one]))
  const stands = new Map<string, MemberStand>()
  const monsterStands = new Map<string, MonsterStand>()
  const insideMember = (spot: Spot): Spot => insideForMember(spot, width, height)
  const insideMonster = (spot: Spot): Spot => ({ x: clamp(spot.x, MONSTER_EDGE.side, width - MONSTER_EDGE.side), y: clamp(spot.y, MONSTER_EDGE.top, height - MONSTER_EDGE.bottom) })
  const seatMember = (id: string, spot: Spot, target?: Spot): void => { stands.set(id, { x: spot.x, y: spot.y, facesLeft: target !== undefined && spot.x > target.x }) }
  const seatMonster = (id: string, spot: Spot, target?: Spot): void => { monsterStands.set(id, { x: spot.x, y: spot.y, facesRight: target !== undefined && spot.x < target.x }) }
  const standing = (): Spot[] => members.filter((one) => !one.dead && stands.has(one.id)).map((one) => stands.get(one.id)!)

  const memberCost = (spot: Spot, target: Spot): number => {
    let cost = crowding(spot, standing())
    // Its own target may cover a little of it; another monster in front of its face is worse.
    for (const other of monsterStands.values()) if (other !== target && other.y >= spot.y) cost += 50 * overlapShare(coreAt(other), faceAt(spot))
    return cost
  }
  const monsterCost = (spot: Spot, own: string): number => {
    let cost = 0
    for (const one of monsters) {
      const other = one.id !== own && one.living ? monsterStands.get(one.id) : undefined
      if (other !== undefined) cost += 150 * overlapShare(coreAt(spot), coreAt(other))
    }
    for (const other of standing()) {
      if (spot.y >= other.y) cost += 90 * overlapShare(coreAt(spot), faceAt(other))
      cost += 30 * overlapShare(coreAt(spot), bodyAt(other))
    }
    return cost
  }

  // The monsters' own places: a newcomer takes the first one nobody stands on.
  const taken: Spot[] = monsters.flatMap((one) => before.monsters.get(one.id) ?? [])
  const slots = monsterSlots(monsters.length + taken.length, width)
  const own = new Map<string, Spot>()
  for (const one of monsters) {
    const known = before.monsters.get(one.id)
    const spot = known ?? slots.find((slot) => taken.every((other) => Math.hypot(other.x - slot.x, other.y - slot.y) > 24)) ?? slots[taken.length % slots.length]!
    if (known === undefined) taken.push(spot)
    own.set(one.id, spot)
  }

  const firstLiving = monsters.find((one) => one.living)
  // Without a living target (before its first blow, after a kill) a fighter goes to the first living monster.
  const targetOf = (member: StageMember): StageMonster | undefined => {
    const hit = monsters.find((one) => one.id === member.targetId)
    return hit !== undefined && (hit.living || (hit.falling === true && member.striking === true)) ? hit : firstLiving
  }

  // First everyone whose place does not depend on the others.
  const fighters: { id: string; target: string }[] = []
  members.forEach((member, at) => {
    const target = fighting && !member.dead && !member.ranged ? targetOf(member) : undefined
    if (target !== undefined) fighters.push({ id: member.id, target: target.id })
    else if (member.dead || (fighting && !member.ranged)) seatMember(member.id, before.members.get(member.id) ?? homes[at]!)
    else seatMember(member.id, homes[at]!)
  })
  const hits = new Map(fighters.map((one) => [one.id, one.target]))
  let walkers: { id: string; target: string }[] = []
  for (const one of monsters) {
    const target = one.targetId === null || one.targetId === undefined ? undefined : memberById.get(one.targetId)
    // One whose member comes to it waits; so does one that shoots, or has nobody in the picture to go to.
    if (fighting && one.living && one.walksUp === true && target !== undefined && !target.dead && hits.get(target.id) !== one.id) walkers.push({ id: one.id, target: target.id })
    else seatMonster(one.id, own.get(one.id)!, target === undefined ? undefined : before.members.get(target.id))
  }

  // Then those who go to somebody, once that one has a place: first whoever still stands right, then who has to walk.
  let waiting = fighters
  while (waiting.length > 0 || walkers.length > 0) {
    const readyFighters = waiting.filter((one) => monsterStands.has(one.target))
    const readyWalkers = readyFighters.length > 0 ? [] : walkers.filter((one) => stands.has(one.target))
    if (readyFighters.length === 0 && readyWalkers.length === 0) {
      // Each waits for another in a ring: the first monster stays where it is and the others go to it.
      const [first] = walkers
      if (first === undefined) break
      seatMonster(first.id, own.get(first.id)!)
      walkers = walkers.slice(1)
      continue
    }
    const moving = readyFighters.filter(({ id, target }) => {
      const spot = before.members.get(id)
      const at = monsterStands.get(target)!
      if (spot === undefined || !isBeside(spot, at) || crowding(spot, standing()) >= 100) return true
      seatMember(id, spot, at)
      return false
    })
    for (const { id, target } of moving) {
      const at = monsterStands.get(target)!
      seatMember(id, placeBeside(at, -1, (spot) => memberCost(spot, at), insideMember), at)
    }
    waiting = waiting.filter((one) => !readyFighters.includes(one))
    for (const { id, target } of readyWalkers) {
      const at = stands.get(target)!
      const spot = before.monsters.get(id)
      seatMonster(id, spot !== undefined && isBeside(spot, at) ? spot : placeBeside(at, 1, (place) => monsterCost(place, id), insideMonster), at)
    }
    walkers = walkers.filter((one) => !readyWalkers.includes(one))
  }
  // Those who wait look at whoever came to them.
  for (const one of monsters) {
    const stand = monsterStands.get(one.id)!
    const target = one.targetId === null || one.targetId === undefined ? undefined : stands.get(one.targetId)
    if (one.living && target !== undefined) stand.facesRight = stand.x < target.x
  }
  return { members: stands, monsters: monsterStands }
}
