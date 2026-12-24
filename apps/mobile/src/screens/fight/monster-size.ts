import type { SheetJson } from '@ro-idle/game-data'
import { compileSprite } from '../../render/draw-list.ts'

/** How far a monster's picture reaches from its feet, in the client's pixels. */
export interface Extent {
  left: number
  right: number
  /** Standing and walking: the HP bar and the name go above this. */
  top: number
  bottom: number
  /** The highest point of its blow, when that is higher. */
  blowTop?: number
}

/** The same on the screen, after a monster that does not fit was made smaller as a whole. */
export interface MonsterFit {
  scale: number
  left: number
  right: number
  top: number
  bottom: number
  /** What it needs above `top`: its bar and name, or the raised weapon. */
  room: number
}

/** A monster without a picture: the size of the box drawn instead. */
const UNKNOWN: Extent = { left: 38, right: 38, top: 56, bottom: 8 }
/** The bar (4), the name (16) and a little air. */
export const LABEL_ROOM = 24
/** The scene is 296 high with a border of 2 above and below; feet stand on whole points, so 2 are kept spare. */
const INNER_HEIGHT = 290
/** A monster is never wider than this share of the picture, so the party keeps its side. */
const WIDEST = 0.64

const known = new WeakMap<SheetJson, Extent>()

/** Reads the size from the monster's own sheet; worked out once per sheet. */
export function extentOf(sheet: SheetJson | null): Extent {
  if (sheet === null) return UNKNOWN
  let extent = known.get(sheet)
  if (extent === undefined) {
    extent = measure(sheet)
    known.set(sheet, extent)
  }
  return extent
}

function measure(sheet: SheetJson): Extent {
  const reach = (group: string): Extent | null => {
    const compiled = compileSprite(sheet, group, 0)
    if (compiled === null) return null
    const out = { left: 0, right: 0, top: 0, bottom: 0 }
    for (const op of compiled.frames.flat()) {
      const angle = (op.rotationDeg * Math.PI) / 180
      const [w, h] = [Math.abs(op.dst.width * op.scaleX) / 2, Math.abs(op.dst.height * op.scaleY) / 2]
      const halfWidth = Math.abs(Math.cos(angle)) * w + Math.abs(Math.sin(angle)) * h
      const halfHeight = Math.abs(Math.sin(angle)) * w + Math.abs(Math.cos(angle)) * h
      out.left = Math.max(out.left, halfWidth - op.x)
      out.right = Math.max(out.right, op.x + halfWidth)
      out.top = Math.max(out.top, halfHeight - op.y)
      out.bottom = Math.max(out.bottom, op.y + halfHeight)
    }
    return out
  }
  const standing = reach('idle')
  if (standing === null || standing.top === 0) return UNKNOWN
  const walking = reach('walk') ?? standing
  return {
    left: standing.left,
    right: standing.right,
    top: Math.max(standing.top, walking.top),
    bottom: Math.max(standing.bottom, walking.bottom),
    blowTop: reach('attack')?.top ?? 0
  }
}

/** The size a monster is drawn at in a scene of this width: its own, or as much smaller as it takes to fit. */
export function fitMonster(extent: Extent, width: number): MonsterFit {
  const { left, right, top, bottom, blowTop = 0 } = extent
  const scale = Math.min(1, (INNER_HEIGHT - LABEL_ROOM) / (top + bottom), INNER_HEIGHT / (blowTop + bottom), (width * WIDEST) / (left + right))
  return { scale, left: left * scale, right: right * scale, top: top * scale, bottom: bottom * scale, room: Math.max(LABEL_ROOM, (blowTop - top) * scale) }
}
