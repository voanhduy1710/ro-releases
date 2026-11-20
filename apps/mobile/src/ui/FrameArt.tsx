import { piece, ArtPiece } from './art.tsx'
import { nineSlice, threeSlice } from './slice.ts'

/** The client's window frame (nine pieces, 14 px corners) drawn behind its parent, filling `width` × `height`. */
export function NineSliceArt({ width, height }: { width: number; height: number }) {
  const caps = { left: piece('sysbox_lu').width, right: piece('sysbox_ru').width, top: piece('sysbox_lu').height, bottom: piece('sysbox_ld').height }
  const r = nineSlice(width, height, caps)
  // The stretched pieces come first; the corners are drawn over their overlap.
  return (
    <>
      <ArtPiece name="sysbox_bg" rect={r.center} />
      <ArtPiece name="sysbox_mu" rect={r.top} />
      <ArtPiece name="sysbox_md" rect={r.bottom} />
      <ArtPiece name="sysbox_lm" rect={r.left} />
      <ArtPiece name="sysbox_rm" rect={r.right} />
      <ArtPiece name="sysbox_lu" rect={r.topLeft} />
      <ArtPiece name="sysbox_ru" rect={r.topRight} />
      <ArtPiece name="sysbox_ld" rect={r.bottomLeft} />
      <ArtPiece name="sysbox_rd" rect={r.bottomRight} />
    </>
  )
}

/** Names of the left cap, the stretching middle and the right cap of a bar. */
export interface Trio {
  left: string
  mid: string
  right: string
}

/** The trio named `<prefix>left`, `<prefix>mid`, `<prefix>right` (buttons, title bars, gauges). */
export const trio = (prefix: string): Trio => ({ left: `${prefix}left`, mid: `${prefix}mid`, right: `${prefix}right` })

/** A bar made of three pieces at `scale` times their size, stretched to `width` × `height`.
 *  `y` moves it down inside its parent (a gauge's fill sits one art pixel below the top of its track). */
export function ThreeSliceArt({ pieces, width, height, scale, y = 0 }: { pieces: Trio; width: number; height: number; scale: number; y?: number }) {
  const r = threeSlice(width, height, piece(pieces.left).width * scale, piece(pieces.right).width * scale)
  const down = (rect: { x: number; y: number; width: number; height: number }) => ({ ...rect, y: rect.y + y })
  return (
    <>
      <ArtPiece name={pieces.mid} rect={down(r.mid)} />
      <ArtPiece name={pieces.left} rect={down(r.left)} />
      <ArtPiece name={pieces.right} rect={down(r.right)} />
    </>
  )
}
