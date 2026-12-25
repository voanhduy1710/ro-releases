import { useMemo, useRef } from 'react'
import { Platform, type LayoutChangeEvent } from 'react-native'
import type { MapRow } from './map-rows.ts'

export interface MapSection {
  /** The area; empty when the list is not sorted by area. */
  title: string
  data: MapRow[]
}

/** The usual heights, for what was not drawn yet: a row, its "Add to roam" button and an area's heading. */
const ROW = 77
const ROAM_BUTTON = 44
const HEADING = 30
/** So many rows measured, and their average height is the guess for the others: in a narrow window names take more lines. */
const SAMPLE = 10

export const ABOVE = 'above'
export const headingId = (area: string): string => `area:${area}`
/** A row is higher while the roam editor is open, so both heights are kept. */
export const rowId = (map: string, roam: boolean): string => (roam ? `roam:${map}` : map)

/**
 * Tells the map list where each of its rows is. Left alone, the list remembers for every row where it was measured. On the
 * web a row that only moves is not measured again, and its place is then guessed without what stands above the maps. The
 * guessed and the measured places leave a gap as high as that; when the edge of the rows to draw falls into it, the list
 * finds no last row and draws every map.
 *
 * Here only heights are remembered (a changed height is always measured), and the places are added up from them, each row
 * starting where the one before it ends. So there is no gap, whatever moves, and no matter how high the part above the
 * maps is or becomes: it counts as a piece of the first row. The list makes its blank spaces from the same numbers, so
 * the places also fit for a row whose height was only guessed. A good guess still matters: after a jump the rows in view
 * move by what the rows drawn above them are higher than guessed.
 *
 * Only for the web: a phone also reports a row that only moved, so its list keeps measuring by itself.
 */
export function useRowPlaces(sections: MapSection[], roam: boolean) {
  const heights = useRef(new Map<string, number>()).current
  // The list's own order: for each section a heading, its rows, and a footer that is always empty (null).
  const ids = useMemo(() => sections.flatMap((s) => [s.title === '' ? null : headingId(s.title), ...s.data.map((r) => rowId(r.map, roam)), null]), [sections, roam])
  const places = useRef<{ ids: unknown; all: { length: number; offset: number; index: number }[] }>({ ids: null, all: [] }).current

  const width = useRef(0)
  // Fixed once there are enough rows: a guess that keeps changing would move the rows in view again and again.
  const guess = useRef<{ plain?: number; roam?: number }>({}).current

  const measured = (id: string) => ({ nativeEvent: { layout } }: LayoutChangeEvent): void => {
    const height = layout.height
    // In another width the names wrap in other places: what is drawn reports again, the rest is guessed again.
    if (layout.width !== width.current) { heights.clear(); delete guess.plain; delete guess.roam; width.current = layout.width; places.ids = null }
    if (heights.get(id) === height) return
    heights.set(id, height)
    places.ids = null
  }
  const getItemLayout = (_: unknown, index: number) => {
    if (places.ids !== ids) {
      const state = roam ? 'roam' : 'plain'
      if (guess[state] === undefined) {
        const known = sections.flatMap((s) => s.data).map((r) => heights.get(rowId(r.map, roam))).filter((h) => h !== undefined)
        if (known.length >= SAMPLE) guess[state] = known.reduce((sum, h) => sum + h, 0) / known.length
      }
      const row = guess[state] ?? (roam ? ROW + ROAM_BUTTON : ROW)
      let offset = 0
      places.all = ids.map((id, i) => {
        const own = id === null ? 0 : (heights.get(id) ?? (id.startsWith('area:') ? HEADING : row))
        const place = { length: i === 0 ? (heights.get(ABOVE) ?? 0) + own : own, offset, index: i }
        offset += place.length
        return place
      })
      places.ids = ids
    }
    return places.all[index] ?? { length: 0, offset: 0, index }
  }
  return { measured, places: Platform.OS === 'web' ? { getItemLayout } : {} }
}
