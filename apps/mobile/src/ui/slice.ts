// Geometry of the stretchable art: where each piece of a nine-slice frame or a three-slice bar goes.
// Everything is in whole display pixels. Stretched pieces reach `overlap` pixels under their neighbours (and are
// drawn first), so a rounding step of the screen can never open a hairline gap between two pieces.

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

/** Size of the four corner pieces in display pixels (the art's pixel size times the scale). */
export interface Caps {
  left: number
  right: number
  top: number
  bottom: number
}

export interface NineSlice {
  topLeft: Rect
  top: Rect
  topRight: Rect
  left: Rect
  center: Rect
  right: Rect
  bottomLeft: Rect
  bottom: Rect
  bottomRight: Rect
}

export interface ThreeSlice {
  left: Rect
  mid: Rect
  right: Rect
}

const rect = (x: number, y: number, width: number, height: number): Rect => ({ x, y, width, height })

/** The nine rectangles of a frame `width` × `height`; a box smaller than its corners is grown to fit them. */
export function nineSlice(width: number, height: number, caps: Caps, overlap = 1): NineSlice {
  const w = Math.max(width, caps.left + caps.right)
  const h = Math.max(height, caps.top + caps.bottom)
  const midW = w - caps.left - caps.right
  const midH = h - caps.top - caps.bottom
  const o = Math.min(overlap, caps.left, caps.right, caps.top, caps.bottom)
  const x2 = w - caps.right
  const y2 = h - caps.bottom
  return {
    topLeft: rect(0, 0, caps.left, caps.top),
    top: rect(caps.left - o, 0, midW + 2 * o, caps.top),
    topRight: rect(x2, 0, caps.right, caps.top),
    left: rect(0, caps.top - o, caps.left, midH + 2 * o),
    center: rect(caps.left - o, caps.top - o, midW + 2 * o, midH + 2 * o),
    right: rect(x2, caps.top - o, caps.right, midH + 2 * o),
    bottomLeft: rect(0, y2, caps.left, caps.bottom),
    bottom: rect(caps.left - o, y2, midW + 2 * o, caps.bottom),
    bottomRight: rect(x2, y2, caps.right, caps.bottom)
  }
}

/** The three rectangles of a bar `width` × `height`: the middle reaches `overlap` under each cap. */
export function threeSlice(width: number, height: number, capLeft: number, capRight: number, overlap = 1): ThreeSlice {
  const w = Math.max(width, capLeft + capRight)
  const o = Math.min(overlap, capLeft, capRight)
  return {
    left: rect(0, 0, capLeft, height),
    mid: rect(capLeft - o, 0, w - capLeft - capRight + 2 * o, height),
    right: rect(w - capRight, 0, capRight, height)
  }
}

/** A measured size as the art uses it: rounded up, so a fractional layout size never leaves a part-pixel uncovered. */
export const wholePixels = (size: number): number => Math.ceil(size - 1e-6)
