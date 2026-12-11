/**
 * Stage 4 Task 9: where up to 12 party members and 12 or more monsters stand in the Fight scene, and how big they are
 * drawn. Each side has one row up to `PER_ROW`, and two rows above that (never a third: a crowd past 12 squeezes the
 * two rows), checked against the real sprite boxes in the test. Since the owner's zoom-out (2026-12-03) every crowd is
 * drawn at scale 1, the client's own pixel size: a smaller scale would drop pixel rows from the art, and two rows at
 * scale 1 are exactly the size the old two-row crowd had (2 x 0.5). With one row of 4 or fewer, the places are those
 * of the stage 3 scene (`scene-layout.ts`), so a small party looks as before.
 *
 * Drawing order: `SpriteCanvas` draws a lower foot line over a higher one. The party is seen from behind, so its lower
 * row (bottom of the screen) is the one nearer the viewer and rightly covers the row above it; the monsters face the
 * viewer, so their lower row is their front row. Both orders come out right from y alone.
 */

export interface Slot {
  /** Where the feet are, from the scene's top left. */
  x: number
  y: number
  /** Multiplies the sprite's normal size. */
  scale: number
}

/** A sprite's box on screen around its feet: `x` is the centre, the box runs from `y - height` to `y`. */
export interface Box {
  left: number
  top: number
  width: number
  height: number
}

export const PER_ROW = 6
/** Scale of a side standing in two rows: the client's pixel size, as a single row (see above). */
export const TWO_ROW_SCALE = 1

/**
 * The on-screen size of a sprite at scale 1 (the scene's `SPRITE_SCALE` is 1): a character with its head
 * is 85 px tall (`MEMBER_HEIGHT`) and about 35 px wide; a Medium monster 38 px tall (`monsterHeight`) and about 32
 * wide. Large monsters are taller; a crowd of them overlaps more (they are rare on the maps a party of 12 farms).
 */
export const MEMBER_BOX = { width: 35, height: 85 }
export const MONSTER_BOX = { width: 32, height: 38 }

/** How big one side of `count` is drawn. */
export function crowdScale(count: number): number {
  if (count <= 4) return 1
  if (count <= PER_ROW) return 1
  return TWO_ROW_SCALE
}

/** The party's back row (bottom of the screen) stands this far above the bottom edge (as the stage 3 scene). */
const PARTY_FEET_MARGIN = 14
/** Distance between the party's two rows, as a share of the scene's height. */
const PARTY_ROW_GAP = 0.15
/** The monsters' single row, as a share of the height (106 px of the stage 3 scene's 296). */
const MONSTER_ROW = 106 / 296
/** With two rows of monsters: the back row's feet, and the gap to the front row, as shares of the height. */
const MONSTER_BACK_ROW = 0.38
const MONSTER_ROW_GAP = 0.12
/** In a row of monsters every other one stands this much further back, so wide ones do not hide each other. */
const MONSTER_STAGGER = 22
const MONSTER_STAGGER_TWO_ROWS = 8

function spread(count: number, width: number): number[] {
  return Array.from({ length: count }, (_, at) => Math.round((width * (at + 1)) / (count + 1)))
}

/** Places for one side: one row, or two rows (the second half a place to the side). */
function side(count: number, width: number, oneRowY: number, rowYs: [number, number], stagger: number, staggerTwoRows: number, maxScale = 1): Slot[] {
  const scale = Math.min(maxScale, crowdScale(count))
  if (count <= PER_ROW) {
    return spread(count, width).map((x, at) => ({ x, y: Math.round(oneRowY - (at % 2) * stagger), scale }))
  }
  const perRow = Math.ceil(count / 2)
  const step = width / (perRow + 1)
  const slots: Slot[] = []
  for (let at = 0; at < count; at++) {
    const row = at < perRow ? 0 : 1
    const place = row === 0 ? at : at - perRow
    const x = Math.round(step * (place + 1) + (row === 1 ? step / 2 : 0) - step / 4)
    slots.push({ x, y: Math.round(rowYs[row] - (place % 2) * staggerTwoRows), scale })
  }
  return slots
}

/** Every place of a fight of `members` against `monsters` in a scene of `width` x `height`. */
export function fightLayout(members: number, monsters: number, width: number, height: number): { players: Slot[]; monsters: Slot[] } {
  const playerCount = Math.max(0, Math.floor(members))
  const monsterCount = Math.max(0, Math.floor(monsters))
  const back = height - PARTY_FEET_MARGIN
  const monsterBack = Math.round(height * MONSTER_BACK_ROW)
  return {
    // Row 0 is the back of the screen for monsters (higher up) and the front for the party (bottom), see the file note.
    players: side(playerCount, width, back, [back, back - Math.round(height * PARTY_ROW_GAP)], 0, 0),
    monsters: side(
      monsterCount,
      width,
      Math.round(height * MONSTER_ROW),
      [monsterBack, monsterBack + Math.round(height * MONSTER_ROW_GAP)],
      MONSTER_STAGGER,
      MONSTER_STAGGER_TWO_ROWS
    )
  }
}

/** The box of a sprite standing at `slot`, of the given size at scale 1. */
export function boxAt(slot: Slot, size: { width: number; height: number }): Box {
  const width = size.width * slot.scale
  const height = size.height * slot.scale
  return { left: slot.x - width / 2, top: slot.y - height, width, height }
}

/** The share of the smaller box that the two boxes have in common, 0 to 1. */
export function overlapShare(a: Box, b: Box): number {
  const w = Math.max(0, Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left))
  const h = Math.max(0, Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top))
  return (w * h) / Math.min(a.width * a.height, b.width * b.height)
}

/** How wide a monster's name may run: the gap between neighbours in its row (the whole width for none). */
export function monsterNameWidth(count: number, width: number): number {
  const inRow = count <= PER_ROW ? count : Math.ceil(count / 2)
  return width / (Math.max(0, inRow) + 1)
}
