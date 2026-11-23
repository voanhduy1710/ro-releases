import { packSheet } from './pack.ts'
import {createHash} from 'node:crypto'
import type { ActAction, ActData, ActLayer, SprFrames } from './types.ts'

/**
 * The JSON written beside every sprite sheet PNG. Format notes for the renderer are in the package README.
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
  /** Optional palette-index mask, same dimensions/rectangles as the RGBA sheet; alpha 0 marks true-color/padding. */
  indexed?: { image: string; palette: string }
}

export interface SheetAction {
  /** `idle`, `attack`, … (see `groupNames`), or `extra<N>` for groups the tool has no name for. */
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
 * mirror (0 | 1, default 0), scaleX (1), scaleY (1), rotation in degrees clockwise (0), tint as `rrggbbaa` (`ffffffff`).
 * x, y is where the centre of the image goes, relative to the sprite's origin (the feet).
 */
export type SheetLayer = [sprite: number, x: number, y: number, ...rest: (number | string)[]]

export type SpriteKind = 'monster' | 'body' | 'head'

/** Action groups in file order; each group has one action per direction. */
export const groupNames: Record<SpriteKind, readonly string[]> = {
  monster: ['idle', 'walk', 'attack', 'hurt', 'die'],
  body: playerGroups(),
  head: playerGroups()
}

function playerGroups(): string[] {
  return [
    'idle', 'walk', 'sit', 'pickup', 'ready', 'attack1', 'hurt', 'freeze1', 'die', 'freeze2', 'attack2', 'attack3',
    'cast'
  ]
}

export const DIRECTION_COUNT = 8
export const ALL_DIRECTIONS: readonly number[] = [0, 1, 2, 3, 4, 5, 6, 7]

export interface BuiltSheet {
  json: SheetJson
  png: Buffer
  /** Layers dropped because they point at a frame the .spr file does not have. */
  brokenLayers: number
  indexPng?: Buffer
  basePalette?:Buffer
}

/** Turns one decoded sprite into a packed PNG and its JSON, keeping only the given directions. */
export function buildSheet(
  name: string,
  kind: SpriteKind,
  spr: SprFrames,
  act: ActData,
  directions: readonly number[]
): BuiltSheet {
  const frameOf = (layer: ActLayer): number => (layer.trueColour ? spr.indexedCount + layer.sprite : layer.sprite)

  // Number the .spr frames the kept actions use, in order of first use; the others are left out of the PNG.
  const sheetIndex = new Map<number, number>()
  let brokenLayers = 0
  const kept: { group: string; direction: number; action: ActAction }[] = []
  act.actions.forEach((action, index) => {
    const direction = index % DIRECTION_COUNT
    if (!directions.includes(direction)) return
    const groupIndex = Math.floor(index / DIRECTION_COUNT)
    const group = groupNames[kind][groupIndex] ?? `extra${groupIndex - groupNames[kind].length + 1}`
    kept.push({ group, direction, action })
    for (const frame of action.frames) {
      for (const layer of frame.layers) {
        const source = frameOf(layer)
        if (source >= spr.frames.length) brokenLayers++
        else if (!sheetIndex.has(source)) sheetIndex.set(source, sheetIndex.size)
      }
    }
  })

  const frames = [...sheetIndex.keys()].map((source) => spr.frames[source]!)
  const sheet = packSheet(frames)
  const indexed = kind !== 'monster' && spr.palette !== undefined && frames.some((frame) => frame.indices !== undefined)
  const indexPng = indexed ? packSheet(frames.map((frame) => {
    const rgba = Buffer.alloc(frame.width * frame.height * 4)
    frame.indices?.forEach((index, pixel) => { rgba[pixel*4] = index; rgba[pixel*4+3] = 255 })
    return { width: frame.width, height: frame.height, rgba }
  })).png : undefined

  const actions: SheetAction[] = []
  const seen = new Map<string, SheetAction>()
  for (const { group, direction, action } of kept) {
    const frames = action.frames.map((frame): SheetFrame => {
      const out: SheetFrame = {
        layers: frame.layers
          .filter((layer) => sheetIndex.has(frameOf(layer)))
          .map((layer) => compactLayer(layer, sheetIndex.get(frameOf(layer))!))
      }
      if (frame.event >= 0) out.sound = frame.event
      if (frame.anchors.length > 0) out.anchors = frame.anchors.map((anchor) => [anchor.x, anchor.y])
      return out
    })
    const delayMs = round(action.delayMs, 2)
    const key = JSON.stringify([group, delayMs, frames])
    const same = seen.get(key)
    if (same) {
      same.directions.push(direction)
      continue
    }
    const entry: SheetAction = { group, directions: [direction], delayMs, frames }
    seen.set(key, entry)
    actions.push(entry)
  }

  return {
    json: {
      format: 1,
      name,
      kind,
      image: `${name}.png`,
      width: sheet.width,
      height: sheet.height,
      sprites: sheet.rects.map((rect) => [rect.x, rect.y, rect.width, rect.height]),
      sounds: act.events,
      actions,
      ...(indexed ? { indexed: { image: `${name}.indices.png`, palette: `palettes/base-${createHash('sha256').update(spr.palette!).digest('hex')}.pal` } } : {})
    },
    png: sheet.png,
    brokenLayers,
    ...(indexPng === undefined ? {} : { indexPng,basePalette:spr.palette! })
  }
}

function compactLayer(layer: ActLayer, sprite: number): SheetLayer {
  const tint = layer.color.map((channel) => channel.toString(16).padStart(2, '0')).join('')
  const optional: (number | string)[] = [
    layer.mirror ? 1 : 0,
    round(layer.scaleX, 4),
    round(layer.scaleY, 4),
    layer.rotation,
    tint
  ]
  const defaults: (number | string)[] = [0, 1, 1, 0, 'ffffffff']
  let length = optional.length
  while (length > 0 && optional[length - 1] === defaults[length - 1]) length--
  return [sprite, layer.x, layer.y, ...optional.slice(0, length)]
}

function round(value: number, digits: number): number {
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}
