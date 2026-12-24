/**
 * Where the two sides of a fight stand (owner 2026-12-24: party on the left, monsters on the right, facing each other;
 * before, the party stood at the bottom and was seen from behind). These are the places a side has by itself: the home
 * of each member and the place each monster comes in to. Who walks up to whom is worked out in `stage.ts`. Plain
 * numbers in points of the scene, so a test can check them. Everything is drawn at the client's own pixel size.
 *
 * Drawing order: `SpriteCanvas` draws a lower foot line over a higher one, so what stands nearer the viewer covers
 * what stands behind it.
 */

export interface Spot {
  /** Where the feet are, from the scene's top left. */
  x: number
  y: number
}

export interface Box {
  left: number
  top: number
  width: number
  height: number
}

/** The top left corner the small map lies in (`Minimap.tsx`, with a name of two lines): no home is behind it. */
export const MAP_CORNER = { width: 80, height: 96 }

/** In a wider window both sides stay this near each other, in the middle. */
const STAGE_MAX = 480

/** The part of the scene the fight takes place in. */
export function stageFrame(width: number): { left: number; width: number } {
  const used = Math.min(width, STAGE_MAX)
  return { left: Math.round((width - used) / 2), width: used }
}

/** A member's face, measured on the client's sheets (all bodies, standing and ready): this far around the feet. */
const FACE = { left: -12, top: -81, width: 26, height: 27 }

export function faceAt({ x, y }: Spot): Box {
  return { left: x + FACE.left, top: y + FACE.top, width: FACE.width, height: FACE.height }
}

/** The share of the smaller box that the two boxes have in common, 0 to 1. */
export function overlapShare(a: Box, b: Box): number {
  const w = Math.max(0, Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left))
  const h = Math.max(0, Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top))
  // A box without a size (a picture without a width yet) covers nothing.
  return w * h === 0 ? 0 : (w * h) / Math.min(a.width * a.height, b.width * b.height)
}

/**
 * Homes of a party of up to four, `[column, feet]`: columns 0 and 1 are the back, 2 and 3 the front. Even the back is near the
 * middle: a monster that goes for an archer stops in front of it, the fighters come up beside the archer, and so the
 * party stays a line on the left with the monster on the right of it.
 */
const SMALL_FRONT: readonly (readonly (readonly [number, number])[])[] = [[], [[1, 200]], [[2, 166], [2, 256]], [[2, 134], [2, 270], [3, 202]], [[2, 126], [2, 234], [3, 180], [3, 282]]]
const SMALL_BEHIND: readonly (readonly (readonly [number, number])[])[] = [[], [[1, 200]], [[1, 214], [0, 150]], [[1, 204], [0, 268], [0, 136]], [[1, 176], [0, 246], [1, 280], [0, 126]]]
/** Homes of a larger party in five columns. The front one (4, and 5 a step behind it) is for the melee fighters. */
const LARGE_FRONT: readonly (readonly [number, number])[] = [[4, 170], [5, 226], [4, 282], [5, 114]]
const LARGE_BEHIND: readonly (readonly [number, number])[] = [
  [3, 198], [3, 142], [3, 254], [2, 226], [2, 170], [2, 282], [2, 114], [1, 238], [1, 282], [1, 194], [0, 216], [0, 262]
]

/** The home of each member, in the order given. Melee fighters take the places in front, ranged ones those behind. */
export function memberHomes(ranged: readonly boolean[], width: number): Spot[] {
  const frame = stageFrame(width)
  const small = ranged.length < SMALL_FRONT.length
  const columnX = small
    ? [0.34, 0.4, 0.52, 0.48].map((share) => Math.max(94, Math.round(frame.width * share)))
    : [0, 1, 2, 3, 4, 3.6].map((column) => Math.round(28 + column * Math.max(32, Math.min(46, frame.width * 0.105))))
  // In a large party the archers and casters stand right behind the front; melee fighters fill it and the places next to them.
  const archers = ranged.filter((one) => one).length
  const front = small ? SMALL_FRONT[ranged.length]! : [...LARGE_FRONT, ...LARGE_BEHIND.slice(archers)]
  const back = small ? SMALL_BEHIND[ranged.length]! : LARGE_BEHIND
  const spotOf = (at: number, from: readonly (readonly [number, number])[]): Spot => {
    const [column, y] = from[at % from.length]!
    return { x: frame.left + columnX[column]!, y }
  }
  let inFront = 0
  let behind = 0
  return ranged.map((one) => (one ? spotOf(behind++, back) : spotOf(inFront++, front)))
}

/** Where the monster the party goes for stands: a little right of the middle of the picture at every width. */
export function middleOf(width: number): Spot {
  const frame = stageFrame(width)
  return { x: frame.left + Math.round(frame.width * 0.55), y: 200 }
}

/**
 * Seats around that monster, `[across, down]` from its feet, best first. All are within one body width (60) of it. Up to
 * four members stand in a line on its left, close to it; a larger party goes on above it and to its far side, and leaves
 * the front open, or a small monster could not be seen.
 */
const SMALL_SEATS: readonly (readonly [number, number])[] = [[-46, 4], [-34, 33], [-35, -27], [-14, -54]]
const LARGE_SEATS: readonly (readonly [number, number])[] = [
  [-55, -6], [-56, 21], [-45, -33], [-38, 46], [-24, -54], [0, -58], [24, -54], [45, -33], [55, -6], [38, 46], [56, 21], [0, -30]
]

/** The seat of each member in a fight, from the monster. Archers and casters take the leftmost, melee fighters the rest. */
export function memberSeats(ranged: readonly boolean[]): Spot[] {
  const seats = ranged.length <= SMALL_SEATS.length ? SMALL_SEATS : LARGE_SEATS
  const used = ranged.map((_, at) => ({ x: seats[at % seats.length]![0], y: seats[at % seats.length]![1], at }))
  const fromLeft = [...used].sort((a, b) => a.x - b.x)
  const archers = ranged.filter((one) => one).length
  const behind = fromLeft.slice(0, archers)
  const front = fromLeft.slice(archers).sort((a, b) => a.at - b.at)
  let [b, f] = [0, 0]
  return ranged.map((one) => {
    const { x, y } = one ? behind[b++]! : front[f++]!
    return { x, y }
  })
}

/** The monsters' places, `[share of the width, feet]`. A place does not depend on how many monsters there are. */
const MONSTER_PLACES: readonly (readonly [number, number])[] = [
  [0.64, 196], [0.8, 132], [0.78, 262], [0.93, 200], [0.95, 120], [0.95, 274],
  [0.64, 280], [0.64, 116], [0.86, 165], [0.86, 232], [0.71, 230], [0.72, 162]
]

export const MONSTER_PLACE_COUNT = MONSTER_PLACES.length

export function monsterSlots(count: number, width: number): Spot[] {
  const frame = stageFrame(width)
  return Array.from({ length: count }, (_, at) => {
    const [share, y] = MONSTER_PLACES[at % MONSTER_PLACES.length]!
    return { x: Math.min(frame.left + Math.round(frame.width * share), width - 16), y }
  })
}
