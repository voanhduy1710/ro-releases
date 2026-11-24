import { useMemo } from 'react'
import { View } from 'react-native'
import type { SheetRef } from '../data/asset-lookup.ts'
import { Placeholder } from './Placeholder.tsx'
import { SpriteCanvas, type SpriteSpec } from './SpriteCanvas.tsx'
import type { PlayMode } from './sheet-math.ts'

export interface SpriteViewProps {
  /** Monster or body sheet; null shows the placeholder. */
  sheet: SheetRef | null
  head?: SheetRef | null
  /** Name shown on the placeholder. */
  label: string
  group: string
  facing: number
  /** On the `spriteNowMs()` clock. */
  startedAtMs: number
  durationMs?: number
  mode?: PlayMode
  frame?: number
  scale?: number
  /** Size of the box in points. The feet stand at the middle of its width, `FEET_AT` of the way down. */
  width: number
  height: number
}

/** How far down the box the feet stand: most of a sprite is above its feet, a little (shadows, tails) below. */
const FEET_AT = 0.8

/**
 * One sprite in a box of its own, for places that show a single figure (a character sheet, a picker). A scene with
 * many sprites uses one `SpriteCanvas` instead: every Skia canvas costs a drawing surface.
 */
export function SpriteView({ sheet, label, width, height, ...rest }: SpriteViewProps) {
  const sprites = useMemo<SpriteSpec[]>(
    () => [{ key: 'only', sheet, label, x: width / 2, y: height * FEET_AT, ...rest }],
    // Sheets are compared by their image id and dye: `assetIndex` hands out a new object for the same sheet on every call.
    [sheet?.image, sheet?.dye?.row, label, width, height, rest.head?.image, rest.head?.dye?.row, rest.group, rest.facing, rest.startedAtMs, rest.durationMs, rest.mode, rest.frame, rest.scale]
  )
  if (sheet === null) {
    return (
      <View style={{ width, height, alignItems: 'center', justifyContent: 'center' }}>
        <Placeholder label={label} />
      </View>
    )
  }
  return <SpriteCanvas width={width} height={height} sprites={sprites} />
}
