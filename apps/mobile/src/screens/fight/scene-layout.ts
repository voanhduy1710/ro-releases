/** Sizes and colours of the Fight scene. Plain numbers, so a test can check them without a screen. */

/** Owner 2026-12-03: fixed zoomed-out default, one client pixel per point; canvas samples nearest. */
export const SPRITE_SCALE = 1

/** The height of the scene on a phone; the width is the screen's. */
export const SCENE_HEIGHT = 296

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
