/** Sizes and colours of the Fight scene. Plain numbers, so a test can check them without a screen. */

/** Owner 2026-12-03: fixed zoomed-out default, one client pixel per point; canvas samples nearest. */
export const SPRITE_SCALE = 1

/** The height of the scene on a phone; the width is the screen's. */
export const SCENE_HEIGHT = 296

/** Height of a party member's sprite, to put its bars and numbers above its head. A monster's is read from its sheet (`monster-size.ts`). */
export const MEMBER_HEIGHT = 85

/** The colour behind the fight: field green, dungeon grey, town sand (contract A7). */
export function backgroundFor(map: string, inTown: boolean): string {
  if (inTown) return '#cdb98a'
  if (/_dun|_in\d|cave|abyss|labyrinth|pyramid|sphinx/.test(map)) return '#7d8088'
  return '#6fa84a'
}
