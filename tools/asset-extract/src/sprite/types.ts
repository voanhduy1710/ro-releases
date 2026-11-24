/** One decoded image, 4 bytes per pixel (R, G, B, A), rows top to bottom. */
export interface RgbaImage {
  width: number
  height: number
  rgba: Buffer
  /** Original palette slots, only for indexed SPR frames (RGB colors can collide). */
  indices?: Buffer
}

/** The images of one .spr file: first the palette-indexed frames, then the true-colour frames. */
export interface SprFrames {
  /** Major × 256 + minor, for example 0x201. */
  version: number
  indexedCount: number
  rgbaCount: number
  frames: RgbaImage[]
  /** 256 R,G,B,unused entries; index zero is transparent regardless of its stored color. */
  palette?: Buffer
}

/** One image placed inside an animation frame. Offsets are in pixels from the sprite's origin (its feet). */
export interface ActLayer {
  /** Where the centre of the image goes. */
  x: number
  y: number
  /** Frame number inside the .spr file, counted separately for indexed and true-colour frames. */
  sprite: number
  /** True when `sprite` counts true-colour frames, which follow the indexed ones in `SprFrames.frames`. */
  trueColour: boolean
  /** Flip the image left-to-right around its centre. */
  mirror: boolean
  /** Tint: every channel of the image is multiplied by channel / 255. */
  color: [red: number, green: number, blue: number, alpha: number]
  scaleX: number
  scaleY: number
  /** Degrees, clockwise. */
  rotation: number
}

/** A point used to join two sprites, for example a head onto a body. */
export interface ActAnchor {
  x: number
  y: number
  attribute: number
}

export interface ActFrame {
  layers: ActLayer[]
  /** Index into `ActData.events`, or -1 when the frame triggers nothing. */
  event: number
  anchors: ActAnchor[]
}

export interface ActAction {
  frames: ActFrame[]
  /** How long each frame of this action stays on screen. */
  delayMs: number
}

export interface ActData {
  /** Major × 256 + minor, for example 0x205. */
  version: number
  actions: ActAction[]
  /** Sound file names, plus the special name `atk` that marks the moment a hit lands. */
  events: string[]
}

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}
