import { type ComponentRef, type RefObject, useLayoutEffect, useRef } from 'react'
import { Platform, type View } from 'react-native'

/** The part of a browser's WebGL context this file touches. */
interface GlBuffer {
  drawingBufferColorSpace: string
}

/**
 * Web only: makes a Skia canvas show colours as they are in the sheet.
 *
 * Skia's web view labels its drawing buffer as Display P3 but writes plain sRGB values into it, so the browser
 * shows every colour a little too strong (measured against the extractor's viewer: up to 16 of 255 per channel on
 * a quarter of Anubis's pixels). Putting the label back to sRGB makes the two match exactly.
 *
 * Give the returned ref to the view that wraps the canvas. It runs after every render because Skia labels the
 * buffer again whenever it has to rebuild its context. By then the canvas already has its context: Skia makes it
 * in a layout effect of its own, and a child's effects run before its parent's.
 */
export function useSrgbBuffer(): RefObject<ComponentRef<typeof View> | null> {
  const wrapper = useRef<ComponentRef<typeof View>>(null)
  useLayoutEffect(() => {
    if (Platform.OS !== 'web') return
    const element = wrapper.current as unknown as Element | null
    const canvas = element?.querySelector('canvas')
    const gl = canvas?.getContext('webgl2') as GlBuffer | null | undefined
    if (gl && gl.drawingBufferColorSpace !== 'srgb') gl.drawingBufferColorSpace = 'srgb'
  })
  return wrapper
}
