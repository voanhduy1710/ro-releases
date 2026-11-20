import type { SheetFrame, SheetJson } from '@ro-idle/game-data'
import { type PlayMode, defaultMode, headOffset, isStill, layerMatrix, pickAction } from './sheet-math.ts'

/** A rectangle the way Skia takes it. */
export interface Box {
  x: number
  y: number
  width: number
  height: number
}

/**
 * One image to draw. Applied in this order, the same as the extractor's viewer: move to (x, y), rotate clockwise,
 * scale (a negative `scaleX` is a mirror), then draw `src` from the sheet into `dst`, which is centred on zero.
 */
export interface DrawOp {
  /** Which sheet the rectangle is cut from. */
  from: 'body' | 'head'
  src: Box
  dst: Box
  x: number
  y: number
  rotationDeg: number
  scaleX: number
  scaleY: number
  /** Red, green, blue, alpha, each 0–1; multiplies the image. */
  tint: [number, number, number, number]
}

/** An action worked out once: for every frame, the images to draw around the sprite's feet at (0, 0). */
export interface CompiledSprite {
  frames: DrawOp[][]
  delayMs: number
  mode: PlayMode
}

/** What to show for one sprite: its frames, or a named box when there is nothing to draw. */
export type SpritePlan = { kind: 'sprite'; compiled: CompiledSprite } | { kind: 'placeholder'; label: string }

export interface SpriteSource {
  /** The monster or body sheet; null when the client had no art for it. */
  sheet: SheetJson | null
  /** A head to join onto a body sheet. */
  head?: SheetJson | null
  /** Text of the placeholder when nothing can be drawn. */
  label: string
  group: string
  facing: number
}

function frameOps(sheet: SheetJson, frame: SheetFrame, from: DrawOp['from'], shiftX: number, shiftY: number): DrawOp[] {
  const ops: DrawOp[] = []
  for (const layer of frame.layers) {
    const rect = sheet.sprites[layer[0]]
    // A layer that points at no image (index -1 in the client's files) draws nothing.
    if (!rect) continue
    const [sx, sy, width, height] = rect
    const placed = layerMatrix(layer)
    ops.push({
      from,
      src: { x: sx, y: sy, width, height },
      dst: { x: -width / 2, y: -height / 2, width, height },
      x: shiftX + placed.x,
      y: shiftY + placed.y,
      rotationDeg: placed.rotationDeg,
      scaleX: placed.mirror ? -placed.scaleX : placed.scaleX,
      scaleY: placed.scaleY,
      tint: placed.tint
    })
  }
  return ops
}

/** Results of `compileSprite`, kept per sheet for as long as the sheet itself is in memory. */
const compiledBySheet = new WeakMap<SheetJson, Map<string, CompiledSprite | null>>()

/**
 * Every frame of one action as a list of images to draw. A head is joined to each body frame through the two
 * anchors; where a frame has no anchor the head is left off that frame. Null when the sheet lacks the action.
 *
 * The answer for the same sheet, action, facing and head is worked out once and handed out again: a fight asks
 * for the same few actions over and over, and getting the very same object back lets the canvas skip its own work.
 */
export function compileSprite(sheet: SheetJson, group: string, facing: number, head?: SheetJson | null): CompiledSprite | null {
  const known = compiledBySheet.get(sheet) ?? new Map<string, CompiledSprite | null>()
  compiledBySheet.set(sheet, known)
  const key = [group, facing, head?.name ?? ''].join('|')
  if (!known.has(key)) known.set(key, compileFresh(sheet, group, facing, head ?? null))
  return known.get(key) ?? null
}

function compileFresh(sheet: SheetJson, group: string, facing: number, head: SheetJson | null): CompiledSprite | null {
  const action = pickAction(sheet, group, facing)
  if (!action || action.frames.length === 0) return null
  const headFrames = head && sheet.kind === 'body' ? (pickAction(head, group, facing)?.frames ?? []) : []
  const shown = isStill(sheet, group) ? action.frames.slice(0, 1) : action.frames

  const frames = shown.map((bodyFrame, index) => {
    const ops = frameOps(sheet, bodyFrame, 'body', 0, 0)
    const headFrame = headFrames[index % (headFrames.length || 1)]
    const offset = head && headFrame ? headOffset(bodyFrame, headFrame) : null
    if (head && headFrame && offset) ops.push(...frameOps(head, headFrame, 'head', offset.x, offset.y))
    return ops
  })
  return { frames, delayMs: action.delayMs, mode: defaultMode(group) }
}

/**
 * Decides what a sprite shows. No sheet, or a sheet with neither the asked action nor `idle` for this facing,
 * gives the placeholder: a missing picture is always visible, never blank.
 */
export function planSprite(source: SpriteSource): SpritePlan {
  const { sheet, head, label, group, facing } = source
  if (sheet === null) return { kind: 'placeholder', label }
  const compiled = compileSprite(sheet, group, facing, head) ?? compileSprite(sheet, 'idle', facing, head)
  return compiled ? { kind: 'sprite', compiled } : { kind: 'placeholder', label }
}
