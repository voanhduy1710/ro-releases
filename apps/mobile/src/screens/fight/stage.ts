import { type MonsterFit, fitMonster } from './monster-size.ts'
import { type Box, type Spot, MONSTER_PLACE_COUNT, faceAt, memberHomes, memberSeats, middleOf, monsterSlots, overlapShare } from './fight-layout.ts'

/**
 * Who stands where in the Fight scene, display only. Owner's rule (answer 1 of the plan, 2026-12-23): a melee fighter
 * stands next to its target, feet within about one body width, and swings there; no jumping, no swing across the
 * picture. It stands on the party's side of the target; several fighters on one monster spread around it. Archers and
 * casters keep their place. Pure: the same input gives the same places, and someone who still stands right is left
 * alone, so the picture stays calm. A monster that fights hand to hand walks up to the member it attacks; one that
 * shoots keeps its distance. Everybody has a seat around the middle, and the monster the party goes for steps in between
 * them: with a kill every two seconds the whole party would otherwise be walking all the time.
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
  /** Its size on the screen (`monster-size.ts`); a middling one when left out. */
  fit?: MonsterFit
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
  /** The monster the whole party goes for next (the game's own choice); the first living one when left out. */
  focusId?: string | null
  /** Where everyone stood, by id. */
  before: { members: ReadonlyMap<string, Spot>; monsters: ReadonlyMap<string, Spot> }
}

export type MemberStand = Spot & { facesLeft: boolean }
export type MonsterStand = Spot & { facesRight: boolean }

export interface Stage {
  members: Map<string, MemberStand>
  monsters: Map<string, MonsterStand>
}

/** A monster of the usual size. */
const USUAL = fitMonster({ left: 38, right: 38, top: 81, bottom: 12 }, Infinity)
/** Feet of a fighter beside the feet of a monster: about one body, further out for a wide one, at the edge of its body. */
const besideOf = (fit: MonsterFit): number => Math.round(Math.max(40, Math.min(78, 21 + fit.left * 0.65)))
/** A monster stops this much further from an archer or a caster, so the fighters find room around it. */
const ROOM_FOR_FIGHTERS = 13
/** A second ring this much further out, for those who find no room in the first. */
const OUTER_PX = 13
/** Places around a target, best first, as shares of the distance across and points down. */
const AROUND: readonly (readonly [number, number])[] = [
  [-1, 4], [-0.74, 34], [-0.74, -28], [-0.5, 45], [-0.5, -41], [-0.1, 45], [-0.1, -41], [0.74, 34], [0.74, -28], [1, 4]
]
/** Standing behind the back of the opponent mixes the two sides: only when a crowd leaves no other room. */
const FAR_SIDE_COST = 90
/** A monster does not walk round to the side of a small party: rather it stands half behind another. */
const MONSTER_FAR_SIDE_COST = 600
/** The feet of a member stay this far inside the picture: half a body to the sides, head and bars above. */
const MEMBER_EDGE = { side: 18, top: 98, bottom: 12 }

const clamp = (value: number, low: number, high: number): number => Math.max(low, Math.min(high, value))

function insideForMember(spot: Spot, width: number, height: number): Spot {
  return { x: clamp(spot.x, MEMBER_EDGE.side, width - MEMBER_EDGE.side), y: clamp(spot.y, MEMBER_EDGE.top, height - MEMBER_EDGE.bottom) }
}

/** Whether feet at `spot` are next to feet at `target`, one of the two being a monster of size `fit`: about one body. */
export function isBeside(spot: Spot, target: Spot, fit: MonsterFit = USUAL): boolean {
  return Math.hypot(spot.x - target.x, spot.y - target.y) <= Math.max(60, besideOf(fit) + OUTER_PX + 1)
}

const isWide = (fit: MonsterFit): boolean => besideOf(fit) > 56
/** Behind a tall monster not even the head of a member can be seen. */
const hidden = (spot: Spot, target: Spot, fit: MonsterFit): boolean => fit.top > 125 && spot.y < target.y - 20 && Math.abs(spot.x - target.x) < fit.left * 0.8
/** Whether a fighter can stay where it stands: next to its target, not inside a wide body and not hidden by a tall one. */
const standsWell = (spot: Spot, target: Spot, fit: MonsterFit): boolean =>
  isBeside(spot, target, fit) && !hidden(spot, target, fit) && (!isWide(fit) || Math.abs(spot.x - target.x) >= besideOf(fit) * 0.6 || spot.y - target.y > 30)

/** The part of a monster that hides what is behind it: without the ends of its wings and weapons. */
function coreAt({ x, y }: Spot, fit: MonsterFit): Box {
  const width = Math.max(28, (fit.left + fit.right) * 0.48)
  const height = Math.max(24, fit.top * 0.56)
  return { left: x - width / 2, top: y - height, width, height }
}

/** The body of a member below its face, which hides the face of whoever stands behind it. */
const bodyAt = ({ x, y }: Spot): Box => ({ left: x - 17, top: y - 54, width: 34, height: 54 })

/** How bad it is to stand at `spot` with the others where they are: covered faces first, then covered bodies. */
function crowding(spot: Spot, others: readonly Spot[]): number {
  let cost = 0
  for (const other of others) {
    const covered = overlapShare(faceAt(spot), faceAt(other))
    if (covered > 0) cost += 200 + 400 * covered
    const [front, behind] = spot.y >= other.y ? [spot, other] : [other, spot]
    cost += 60 * overlapShare(bodyAt(front), faceAt(behind)) + 25 * overlapShare(bodyAt(spot), bodyAt(other))
    if (Math.hypot(spot.x - other.x, spot.y - other.y) < 14) cost += 400
  }
  return cost
}

/** The best free place around `target`; `side` -1 is its left, 1 its right. */
function placeBeside(target: Spot, near: number, side: 1 | -1, farSide: number, cost: (spot: Spot) => number, inside: (spot: Spot) => Spot): Spot {
  let best = inside({ x: target.x - side * near, y: target.y })
  let bestCost = Infinity
  for (const [ring, distance] of [near, near + OUTER_PX].entries()) {
    AROUND.forEach(([across, down], at) => {
      const spot = inside({ x: Math.round(target.x - side * across * distance), y: Math.round(target.y + down * (ring === 0 ? 1 : 1.1)) })
      const here = cost(spot) + at * 3 + ring * 30 + (across > 0 ? farSide : 0)
      if (here < bestCost) [best, bestCost] = [spot, here]
    })
  }
  return best
}

export function arrangeFight({ width, height, fighting, members, monsters, focusId, before }: StageInput): Stage {
  const small = members.length <= 4
  const homes = memberHomes(members.map((one) => one.ranged), width)
  const memberById = new Map(members.map((one) => [one.id, one]))
  const stands = new Map<string, MemberStand>()
  const monsterStands = new Map<string, MonsterStand>()
  const insideMember = (spot: Spot): Spot => insideForMember(spot, width, height)
  const fits = new Map(monsters.map((one) => [one.id, one.fit ?? USUAL]))
  const fitOf = (id: string): MonsterFit => fits.get(id)!
  /** The whole monster in the picture, with its bar and name. The scene has a border of 2 above and below. */
  const insideMonster = (spot: Spot, fit: MonsterFit): Spot => ({
    x: Math.round(clamp(spot.x, Math.ceil(fit.left), Math.floor(width - fit.right))),
    y: Math.round(clamp(spot.y, Math.ceil(fit.top + fit.room), Math.floor(height - 4 - fit.bottom)))
  })
  const seatMember = (id: string, spot: Spot, target?: Spot): void => { stands.set(id, { x: spot.x, y: spot.y, facesLeft: target !== undefined && spot.x > target.x }) }
  const seatMonster = (id: string, spot: Spot, target?: Spot): void => { monsterStands.set(id, { x: spot.x, y: spot.y, facesRight: target !== undefined && spot.x < target.x }) }
  const standing = (): Spot[] => members.filter((one) => !one.dead && stands.has(one.id)).map((one) => stands.get(one.id)!)

  const memberCost = (spot: Spot, target: Spot, targetId: string): number => {
    let cost = crowding(spot, standing())
    // Neither right in front of its target, which would hide it, nor half hidden behind it, as behind a tall one.
    const { left, top } = fitOf(targetId)
    if (spot.y >= target.y) cost += 45 * overlapShare(coreAt(target, fitOf(targetId)), { left: spot.x - 17, top: spot.y - 81, width: 34, height: 81 })
    else cost += 60 * overlapShare({ left: target.x - left * 0.8, top: target.y - top * 0.8, width: left * 1.6, height: top * 0.8 }, bodyAt(spot))
    for (const [id, other] of monsterStands) if (other !== target && other.y >= spot.y) cost += 50 * overlapShare(coreAt(other, fitOf(id)), faceAt(spot))
    return cost
  }
  const monsterCost = (spot: Spot, own: string): number => {
    let cost = 0
    const core = coreAt(spot, fitOf(own))
    for (const one of monsters) {
      const other = one.id !== own && one.living ? monsterStands.get(one.id) : undefined
      if (other !== undefined) cost += 150 * overlapShare(core, coreAt(other, fitOf(one.id)))
    }
    for (const other of standing()) {
      if (spot.y >= other.y) cost += 90 * overlapShare(core, faceAt(other))
      cost += 30 * overlapShare(core, bodyAt(other))
    }
    return cost
  }

  // The monsters' own places: a newcomer takes the first one where it is not behind or in front of another.
  const taken = monsters.flatMap((one) => { const spot = before.monsters.get(one.id); return spot === undefined ? [] : [{ spot, fit: fitOf(one.id) }] })
  const slots = monsterSlots(MONSTER_PLACE_COUNT, width)
  const own = new Map<string, Spot>()
  for (const one of monsters) {
    const fit = fitOf(one.id)
    let spot = before.monsters.get(one.id)
    if (spot === undefined) {
      let bestCost = Infinity
      for (const [at, slot] of slots.entries()) {
        const place = insideMonster(slot, fit)
        let cost = at * 0.02
        for (const other of taken) cost += overlapShare(coreAt(place, fit), coreAt(other.spot, other.fit)) + (Math.hypot(other.spot.x - place.x, other.spot.y - place.y) < 20 ? 1 : 0)
        if (cost < bestCost) [spot, bestCost] = [place, cost]
      }
      taken.push({ spot: spot!, fit })
    }
    own.set(one.id, spot!)
  }

  const focus = monsters.find((one) => one.living && one.id === focusId) ?? monsters.find((one) => one.living)
  // Without a living target (before its first blow, after a kill) a fighter goes to the monster the party hits next.
  const targetOf = (member: StageMember): StageMonster | undefined => {
    const hit = monsters.find((one) => one.id === member.targetId)
    return hit !== undefined && (hit.living || (hit.falling === true && member.striking === true)) ? hit : focus
  }

  // In a fight everybody has a seat around the middle, and the monster the party goes for steps in there.
  const middle = middleOf(width)
  const stepsIn = fighting && focus?.walksUp === true ? focus.id : undefined
  if (stepsIn !== undefined) seatMonster(stepsIn, insideMonster(middle, fitOf(stepsIn)))
  const seats = memberSeats(members.map((one) => one.ranged))
  /** A seat around feet at `at`; the edge of a wide body is further out. */
  const seatAt = (index: number, at: Spot, fit: MonsterFit): Spot => {
    const { x, y } = seats[index]!
    return insideMember({ x: Math.round(at.x + x * (isWide(fit) ? besideOf(fit) / besideOf(USUAL) : 1)), y: at.y + y })
  }
  const waitingPlace = (index: number): Spot => (fighting ? seatAt(index, middle, USUAL) : homes[index]!)

  // First everyone whose place does not depend on the others.
  const fighters: { id: string; target: string }[] = []
  members.forEach((member, at) => {
    const target = fighting && !member.dead && !member.ranged ? targetOf(member) : undefined
    if (target !== undefined) fighters.push({ id: member.id, target: target.id })
    else seatMember(member.id, (member.dead || (fighting ? !member.ranged : member.striking === true) ? before.members.get(member.id) : undefined) ?? waitingPlace(at), fighting ? middle : undefined)
  })
  const hits = new Map(fighters.map((one) => [one.id, one.target]))
  let walkers: { id: string; target: string }[] = []
  for (const one of monsters) {
    if (one.id === stepsIn) continue
    const target = one.targetId === null || one.targetId === undefined ? undefined : memberById.get(one.targetId)
    // One whose member comes to it waits; so does one that shoots, or has nobody in the picture to go to.
    if (fighting && one.living && one.walksUp === true && target !== undefined && !target.dead && hits.get(target.id) !== one.id) walkers.push({ id: one.id, target: target.id })
    else seatMonster(one.id, own.get(one.id)!, target === undefined ? undefined : before.members.get(target.id))
  }

  // How crowded a place may get before its fighter looks for another; in a larger party only one that is taken.
  const restless = small ? 60 : 600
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
      if (spot === undefined || !standsWell(spot, at, fitOf(target)) || crowding(spot, standing()) >= restless) return true
      seatMember(id, spot, at)
      return false
    })
    for (const { id, target } of moving) {
      const at = monsterStands.get(target)!
      const seat = seatAt(members.findIndex((one) => one.id === id), at, fitOf(target))
      const free = isBeside(seat, at, fitOf(target)) && !hidden(seat, at, fitOf(target)) && crowding(seat, standing()) < restless
      seatMember(id, free ? seat : placeBeside(at, besideOf(fitOf(target)), -1, FAR_SIDE_COST, (spot) => memberCost(spot, at, target), insideMember), at)
    }
    waiting = waiting.filter((one) => !readyFighters.includes(one))
    for (const { id, target } of readyWalkers) {
      const at = stands.get(target)!
      const fit = fitOf(id)
      const spot = before.monsters.get(id)
      seatMonster(id, spot !== undefined && isBeside(spot, at, fit) ? spot : placeBeside(at, besideOf(fit) + (memberById.get(target)!.ranged ? ROOM_FOR_FIGHTERS : 0), 1, small ? MONSTER_FAR_SIDE_COST : FAR_SIDE_COST, (place) => monsterCost(place, id), (place) => insideMonster(place, fit)), at)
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
