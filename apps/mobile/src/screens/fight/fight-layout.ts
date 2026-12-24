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
  return (w * h) / Math.min(a.width * a.height, b.width * b.height)
}

/** Homes of a party of up to four, `[column, feet]`: column 0 is the back (below the small map), 1 the front. */
const SMALL_PARTY: readonly (readonly (readonly [number, number])[])[] = [
  [],
  [[1, 214]],
  [[1, 170], [0, 250]],
  [[1, 142], [0, 208], [1, 262]],
  [[1, 132], [1, 226], [0, 194], [0, 272]]
]
/** Homes of a larger party in four columns, from the front to the back. */
const LARGE_PARTY: readonly (readonly [number, number])[] = [
  [3, 170], [3, 282], [2, 226], [2, 114], [3, 226], [3, 114], [2, 282], [2, 170],
  [1, 237], [0, 282], [0, 194], [1, 194], [1, 282], [0, 237]
]

/** The home of each member, in the order given. Melee fighters take the places in front, ranged ones those behind. */
export function memberHomes(ranged: readonly boolean[], width: number): Spot[] {
  const frame = stageFrame(width)
  const small = ranged.length < SMALL_PARTY.length
  const columnX = small
    ? [Math.round(frame.width * 0.095), Math.max(98, Math.round(frame.width * 0.28))]
    : [0, 1, 2, 3].map((column) => Math.round(26 + column * Math.max(34, Math.min(46, frame.width * 0.105))))
  const places = small ? [...SMALL_PARTY[ranged.length]!].sort((a, b) => b[0] - a[0]) : LARGE_PARTY.slice()
  // A larger party fills the front from the front and the back from the back; what is left in between stays free.
  const front = ranged.filter((one) => !one).length
  const back = small ? places.slice(front) : places.slice(front).reverse()
  const spotOf = (at: number, from: readonly (readonly [number, number])[]): Spot => {
    const [column, y] = from[at % from.length]!
    return { x: frame.left + columnX[column]!, y }
  }
  let melee = 0
  let behind = 0
  return ranged.map((one) => (one ? spotOf(behind++, back) : spotOf(melee++, places)))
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
