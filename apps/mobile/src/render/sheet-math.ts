import type { SheetAction, SheetFrame, SheetJson, SheetLayer } from '@ro-idle/game-data'

/** `loop` starts again after the last frame; `once` stays on the last frame. */
export type PlayMode = 'loop' | 'once'

/** A layer with every optional value filled in, ready to be turned into a transform. */
export interface LayerPlacement {
  /** Where the centre of the image goes, from the sprite's origin (its feet). */
  x: number
  y: number
  mirror: boolean
  scaleX: number
  scaleY: number
  /** Degrees, clockwise. */
  rotationDeg: number
  /** Red, green, blue, alpha, each 0–1. The image's colours and alpha are multiplied by it. */
  tint: [number, number, number, number]
}

const OPAQUE_WHITE = 'ffffffff'

/** Groups that keep playing until the game says otherwise; every other group plays once and holds its last frame. */
const LOOPING_GROUPS = new Set(['idle', 'walk', 'sit', 'ready', 'freeze1', 'freeze2'])

/** In these groups the frames of a player body or head are head turns, not an animation: only frame 0 is shown. */
const HEAD_TURN_GROUPS = new Set(['idle', 'sit'])

/** The animation a sheet has for this group and facing; null when it has none (`extra9`, or a facing left out). */
export function pickAction(sheet: SheetJson, group: string, facing: number): SheetAction | null {
  return sheet.actions.find((action) => action.group === group && action.directions.includes(facing)) ?? null
}

export function defaultMode(group: string): PlayMode {
  return LOOPING_GROUPS.has(group) ? 'loop' : 'once'
}

/** True when the action must not be animated: a player's `idle` and `sit` (their frames are head turns). */
export function isStill(sheet: SheetJson, group: string): boolean {
  return sheet.kind !== 'monster' && HEAD_TURN_GROUPS.has(group)
}

/**
 * Which frame shows after `elapsedMs`. `durationMs` stretches the whole action to that length; without it the
 * sheet's own `delayMs` per frame is used. Runs inside the drawing worklet, so it takes plain numbers.
 */
export function frameIndexOf(
  frameCount: number,
  delayMs: number,
  elapsedMs: number,
  mode: PlayMode,
  durationMs: number | null
): number {
  'worklet'
  if (frameCount <= 1 || elapsedMs <= 0) return 0
  const perFrame = durationMs === null ? delayMs : durationMs / frameCount
  if (perFrame <= 0) return mode === 'loop' ? 0 : frameCount - 1
  const passed = Math.floor(elapsedMs / perFrame)
  return mode === 'loop' ? passed % frameCount : Math.min(passed, frameCount - 1)
}

export function frameIndexAt(action: SheetAction, elapsedMs: number, mode: PlayMode, durationMs?: number): number {
  return frameIndexOf(action.frames.length, action.delayMs, elapsedMs, mode, durationMs ?? null)
}

/** How long one pass through the action takes. */
export function actionLengthMs(action: SheetAction, durationMs?: number): number {
  return durationMs ?? action.delayMs * action.frames.length
}

/**
 * When the blow lands, counted from the start of the action: the start of the frame the sheet marks with `atk`,
 * or the middle of the action when no frame is marked (player sheets never are).
 */
export function hitFrameMs(sheet: SheetJson, action: SheetAction, durationMs?: number): number {
  const length = actionLengthMs(action, durationMs)
  const marker = sheet.sounds.indexOf('atk')
  const hitFrame = marker < 0 ? -1 : action.frames.findIndex((frame) => frame.sound === marker)
  if (hitFrame < 0 || action.frames.length === 0) return length / 2
  return (length * hitFrame) / action.frames.length
}

/** Fills in the values a layer may leave off its end: no mirror, scale 1, no rotation, opaque white. */
export function layerMatrix(layer: SheetLayer): LayerPlacement {
  const [, x, y, mirror = 0, scaleX = 1, scaleY = 1, rotation = 0, tint = OPAQUE_WHITE] = layer
  const hex = typeof tint === 'string' && tint.length === 8 ? tint : OPAQUE_WHITE
  const channel = (at: number): number => parseInt(hex.slice(at, at + 2), 16) / 255
  return {
    x,
    y,
    mirror: mirror === 1,
    scaleX: Number(scaleX),
    scaleY: Number(scaleY),
    rotationDeg: Number(rotation),
    tint: [channel(0), channel(2), channel(4), channel(6)]
  }
}

/**
 * Where a head's origin goes relative to the body's origin: body anchor − head anchor, for the same group, facing
 * and frame number. Null when either frame carries no anchor, in which case the head cannot be placed.
 */
export function headOffset(bodyFrame: SheetFrame, headFrame: SheetFrame): { x: number; y: number } | null {
  const body = bodyFrame.anchors?.[0]
  const head = headFrame.anchors?.[0]
  if (!body || !head) return null
  return { x: body[0] - head[0], y: body[1] - head[1] }
}
