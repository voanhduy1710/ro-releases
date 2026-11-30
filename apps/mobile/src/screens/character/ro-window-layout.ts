import type { Stat } from '@ro-idle/game-data'
import type { WornSlot } from '@ro-idle/game-core'

// Where things sit on the client's own window art, in the art's pixels (measured from the extracted PNGs). The
// window draws the art scaled to the width it has and places the text and buttons at these spots times the scale.

/** A rectangle in art pixels. */
export interface ArtRect {
  x: number
  y: number
  width: number
  height: number
}

/** `equipwin_bg.png`: five slot rows on each side of the figure. */
export const EQUIP_ART = { name: 'equipwin_bg', width: 280, height: 130 } as const

/** `statwin_bg.png`: the six stats on the left, Atk to Guild on the right. */
export const STATUS_ART = { name: 'statwin_bg', width: 280, height: 103 } as const

/** The slot rows of the equipment art: lines at y 26, 51, 77 and 103; bottom at 129. */
const EQUIP_ROWS: readonly { top: number; bottom: number }[] = [
  { top: 1, bottom: 26 },
  { top: 27, bottom: 51 },
  { top: 52, bottom: 77 },
  { top: 78, bottom: 103 },
  { top: 104, bottom: 129 }
]

/** The places as the client's equipment window has them, top to bottom (left, right). */
export const EQUIP_LEFT: readonly WornSlot[] = ['headTop', 'headLow', 'rightHand', 'garment', 'accessoryLeft']
export const EQUIP_RIGHT: readonly WornSlot[] = ['headMid', 'armor', 'leftHand', 'shoes', 'accessoryRight']

export interface EquipSlotLayout {
  slot: WornSlot
  side: 'left' | 'right'
  /** The whole touch area of the place: icon and name. */
  area: ArtRect
  /** The 24 px oval the item icon sits on. */
  icon: ArtRect
  /** Where the item's name is written (it covers the faint label printed in the art). */
  name: ArtRect
}

/** The ten places: ovals at x 5-29 (left) and 250-274 (right), names between the oval and the figure column. */
export const EQUIP_SLOTS: readonly EquipSlotLayout[] = EQUIP_ROWS.flatMap((row, index) => {
  const middle = Math.round((row.top + row.bottom) / 2)
  const icon = (x: number): ArtRect => ({ x, y: middle - 12, width: 24, height: 24 })
  const height = row.bottom - row.top
  return [
    {
      slot: EQUIP_LEFT[index]!,
      side: 'left' as const,
      area: { x: 1, y: row.top, width: 112, height },
      icon: icon(5),
      name: { x: 31, y: row.top + 1, width: 81, height: height - 2 }
    },
    {
      slot: EQUIP_RIGHT[index]!,
      side: 'right' as const,
      area: { x: 170, y: row.top, width: 109, height },
      icon: icon(250),
      name: { x: 171, y: row.top + 1, width: 78, height: height - 2 }
    }
  ]
})

/** The figure's column between the two sides (x 114-169), down to the shadow drawn at about y 114. */
export const EQUIP_FIGURE: ArtRect & { feetY: number } = { x: 114, y: 0, width: 55, height: 129, feetY: 114 }

/** The stat rows of the status art: boxes at y 6-18, 22-34, ... (16 apart). */
const statTop = (index: number): number => 6 + 16 * index
const STAT_ORDER: readonly Stat[] = ['str', 'agi', 'vit', 'int', 'dex', 'luk']

export interface StatRowLayout {
  stat: Stat
  /** "10+3": the long grey box, x 37-75. */
  value: ArtRect
  /** The small box the raise arrow sits in, x 77-87. */
  raise: ArtRect
  /** Points the next raise costs, x 89-102. */
  cost: ArtRect
  /** What a press covers: the arrow box, the cost and the gap up to the right column. */
  touch: ArtRect
}

export const STATUS_STAT_ROWS: readonly StatRowLayout[] = STAT_ORDER.map((stat, index) => {
  const y = statTop(index) + 1
  return {
    stat,
    value: { x: 37, y, width: 39, height: 11 },
    raise: { x: 77, y, width: 11, height: 11 },
    cost: { x: 89, y, width: 14, height: 11 },
    touch: { x: 76, y: statTop(index) - 2, width: 40, height: 16 }
  }
})

/** The right part's lines: under each line at y 17, 33, ... the value sits on it. */
export type StatusNumberKey = 'atk' | 'matk' | 'hit' | 'critical' | 'def' | 'mdef' | 'flee' | 'aspd' | 'statusPoint' | 'guild'

/** Value boxes of the right part: Atk column values x 148-193, Def column x 228-274; the last two run the full width. */
export const STATUS_NUMBERS: readonly { key: StatusNumberKey; rect: ArtRect }[] = [
  { key: 'atk', rect: { x: 146, y: 5, width: 47, height: 12 } },
  { key: 'matk', rect: { x: 146, y: 21, width: 47, height: 12 } },
  { key: 'hit', rect: { x: 146, y: 37, width: 47, height: 12 } },
  { key: 'critical', rect: { x: 159, y: 53, width: 34, height: 12 } },
  { key: 'def', rect: { x: 228, y: 5, width: 46, height: 12 } },
  { key: 'mdef', rect: { x: 228, y: 21, width: 46, height: 12 } },
  { key: 'flee', rect: { x: 228, y: 37, width: 46, height: 12 } },
  { key: 'aspd', rect: { x: 230, y: 53, width: 44, height: 12 } },
  { key: 'statusPoint', rect: { x: 190, y: 69, width: 84, height: 12 } },
  { key: 'guild', rect: { x: 160, y: 85, width: 114, height: 12 } }
]

/** The art drawn as large as the width allows, but never more than twice its size. */
export function artScale(availableWidth: number, artWidth: number): number {
  if (!(availableWidth > 0)) return 1
  return Math.min(2, availableWidth / artWidth)
}

/** A rectangle in art pixels, in points at `scale`. */
export function scaled(rect: ArtRect, scale: number): { left: number; top: number; width: number; height: number } {
  return { left: rect.x * scale, top: rect.y * scale, width: rect.width * scale, height: rect.height * scale }
}
