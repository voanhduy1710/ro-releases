import { PNG } from 'pngjs'
import type { Rect, RgbaImage } from './types.ts'

/** Transparent pixels kept around every frame so scaled drawing never picks up a neighbour. */
const PADDING = 1
/** Widest sheet the packer aims for; phone GPUs commonly stop at 4096. */
const MAX_WIDTH = 2048
/** PNG row filter that gave the smallest files on the client's pixel art, and is faster than trying all five. */
const PAETH_FILTER = 4

export interface Sheet {
  png: Buffer
  width: number
  height: number
  /** One rectangle per input frame, in input order. */
  rects: Rect[]
}

/**
 * Packs frames into one PNG, untrimmed, in rows ("shelves") of similar height.
 * Frames keep their full size because animation offsets refer to the centre of the original frame.
 */
export function packSheet(frames: readonly RgbaImage[]): Sheet {
  const area = frames.reduce((sum, frame) => sum + (frame.width + PADDING) * (frame.height + PADDING), 0)
  const widest = frames.reduce((max, frame) => Math.max(max, frame.width), 0)
  const sheetWidth = Math.max(widest + 2 * PADDING, Math.min(MAX_WIDTH, Math.ceil(Math.sqrt(area)) + PADDING))

  const tallestFirst = frames.map((_, index) => index).sort((a, b) => frames[b]!.height - frames[a]!.height || a - b)
  const rects = new Array<Rect>(frames.length)
  let x = PADDING
  let y = PADDING
  let shelfHeight = 0
  let usedWidth = PADDING
  for (const index of tallestFirst) {
    const { width, height } = frames[index]!
    if (x + width + PADDING > sheetWidth && x > PADDING) {
      x = PADDING
      y += shelfHeight + PADDING
      shelfHeight = 0
    }
    rects[index] = { x, y, width, height }
    x += width + PADDING
    usedWidth = Math.max(usedWidth, x)
    shelfHeight = Math.max(shelfHeight, height)
  }

  const png = new PNG({ width: usedWidth, height: y + shelfHeight + PADDING })
  png.data.fill(0)
  frames.forEach((frame, index) => {
    const rect = rects[index]!
    for (let row = 0; row < frame.height; row++) {
      const from = row * frame.width * 4
      frame.rgba.copy(png.data, ((rect.y + row) * png.width + rect.x) * 4, from, from + frame.width * 4)
    }
  })
  return { png: PNG.sync.write(png, { filterType: PAETH_FILTER }), width: png.width, height: png.height, rects }
}

/** Cuts one rectangle back out of an encoded sheet. */
export function cutFrame(sheetPng: Buffer, rect: Rect): RgbaImage {
  const sheet = PNG.sync.read(sheetPng)
  const rgba = Buffer.alloc(rect.width * rect.height * 4)
  for (let row = 0; row < rect.height; row++) {
    const from = ((rect.y + row) * sheet.width + rect.x) * 4
    sheet.data.copy(rgba, row * rect.width * 4, from, from + rect.width * 4)
  }
  return { width: rect.width, height: rect.height, rgba }
}
