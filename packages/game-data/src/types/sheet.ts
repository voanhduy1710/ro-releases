/**
 * The JSON written beside every sprite sheet PNG by `tools/asset-extract`. Format notes for the renderer are in that
 * package's README. This is the app's copy of the types; the extractor's own `sprite/sheet.ts` still defines them too.
 */
export interface SheetJson {
  format: 1
  name: string
  kind: SpriteKind
  /** File name of the PNG, in the same folder as this JSON. */
  image: string
  width: number
  height: number
  /** Rectangles in the PNG: x, y, width, height. Layers refer to them by position in this list. */
  sprites: [x: number, y: number, width: number, height: number][]
  /** Names a frame's `sound` points into. `atk` is not a sound: it marks the frame on which a hit lands. */
  sounds: string[]
  actions: SheetAction[]
}

export interface SheetAction {
  /** `idle`, `attack`, … or `extra<N>` for groups the extractor has no name for. */
  group: string
  /** Facings that share these frames: 0 = toward the viewer (south), then clockwise seen from above. */
  directions: number[]
  delayMs: number
  frames: SheetFrame[]
}

export interface SheetFrame {
  layers: SheetLayer[]
  sound?: number
  /** Points for joining sprites: draw a head at body anchor − head anchor. */
  anchors?: [x: number, y: number][]
}

/**
 * sprite, x, y, then optional values that may be left off from the right when they are all default:
 * mirror (0 | 1), scaleX, scaleY, rotation in degrees clockwise, tint as `rrggbbaa`.
 */
export type SheetLayer = [sprite: number, x: number, y: number, ...rest: (number | string)[]]

export type SpriteKind = 'monster' | 'body' | 'head'
