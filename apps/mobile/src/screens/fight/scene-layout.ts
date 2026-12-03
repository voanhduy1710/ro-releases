/** Where things stand in the Fight scene. Plain numbers, so a test can check them without a screen. */

export interface Spot {
  /** Where the feet are, in points from the scene's top left. */
  x: number
  y: number
}

/** Owner 2026-12-03: fixed zoomed-out default, one client pixel per point; canvas samples nearest. */
export const SPRITE_SCALE = 1

/** The height of the scene on a phone; the width is the screen's. */
export const SCENE_HEIGHT = 296

/** How far the feet of the party stand above the bottom edge of the scene. */
const PARTY_FEET_MARGIN = 14
/** The monsters' row: the feet of the first stand this far from the top. */
const MONSTER_FEET_Y = 106

/** `count` places spread evenly across `width`, with equal gaps at both ends. */
function spread(count: number, width: number): number[] {
  return Array.from({ length: count }, (_, at) => Math.round((width * (at + 1)) / (count + 1)))
}

/** The monsters stand in a row near the top; neighbours differ in depth so wide ones do not hide each other. */
export function monsterSpots(count: number, width: number): Spot[] {
  return spread(count, width).map((x, at) => ({ x, y: MONSTER_FEET_Y - (at % 2) * 22 }))
}

/** The party stands at the bottom, seen from behind; one member is in the middle, more spread to both sides. */
export function memberSpots(count: number, width: number, height: number): Spot[] {
  return spread(count, width).map((x) => ({ x, y: height - PARTY_FEET_MARGIN }))
}

/** How tall a monster of this size stands on screen, to put its HP bar and numbers above its head. */
export function monsterHeight(size: 'Small' | 'Medium' | 'Large' | string): number {
  if (size === 'Small') return 28
  if (size === 'Large') return 65
  return 38
}

/** Height of a party member's sprite, for the same reason. */
export const MEMBER_HEIGHT = 85

/** The colour behind the fight: field green, dungeon grey, town sand (contract A7). */
export function backgroundFor(map: string, inTown: boolean): string {
  if (inTown) return '#cdb98a'
  if (/_dun|_in\d|cave|abyss|labyrinth|pyramid|sphinx/.test(map)) return '#7d8088'
  return '#6fa84a'
}
