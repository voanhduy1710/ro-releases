import { useState } from 'react'
import { Image, Platform, type ImageStyle, type LayoutChangeEvent, type StyleProp } from 'react-native'
import { assetIndex } from '../data/asset-index.ts'
import type { UiPiece } from '../data/asset-lookup.ts'
import { wholePixels, type Rect } from './slice.ts'

/** Pixel art must not be smoothed when it is scaled up: browsers need to be told. (Android: see the report.) */
export const crisp = (Platform.OS === 'web' ? { imageRendering: 'pixelated' } : {}) as ImageStyle

/** A named piece of the client's window art. A missing name is a bug in the kit (the copy script lists them). */
export function piece(name: string): UiPiece {
  const found = assetIndex.uiPiece(name)
  if (found === null) throw new Error(`UI piece "${name}" is not in the bundled art. Run "pnpm --filter @ro-idle/mobile assets:copy".`)
  return found
}

/** One art piece drawn into a whole-pixel rectangle of its parent (stretched to fit). Does not take touches. */
export function ArtPiece({ name, rect, style }: { name: string; rect: Rect; style?: StyleProp<ImageStyle> }) {
  return (
    <Image
      source={piece(name).source}
      resizeMode="stretch"
      fadeDuration={0}
      pointerEvents="none"
      style={[{ position: 'absolute', left: rect.x, top: rect.y, width: rect.width, height: rect.height }, crisp, style]}
    />
  )
}

/** An art piece at `scale` times its own size, in the normal layout flow. */
export function ArtImage({ name, scale = 1, style }: { name: string; scale?: number; style?: StyleProp<ImageStyle> }) {
  const p = piece(name)
  return (
    <Image
      source={p.source}
      resizeMode="stretch"
      fadeDuration={0}
      style={[{ width: p.width * scale, height: p.height * scale }, crisp, style]}
    />
  )
}

/** The size of a box as laid out, in whole pixels (null until the first layout). Feed `onLayout` to the box. */
export function useBoxSize() {
  const [size, setSize] = useState<{ width: number; height: number } | null>(null)
  const onLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout
    const next = { width: wholePixels(width), height: wholePixels(height) }
    setSize((old) => (old && old.width === next.width && old.height === next.height ? old : next))
  }
  return { size, onLayout }
}
