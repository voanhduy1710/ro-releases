import { type SkImage, Skia, loadData } from '@shopify/react-native-skia'
import { useEffect, useSyncExternalStore } from 'react'
import type { SheetRef } from '../data/asset-lookup.ts'
import { assetUri } from './asset-uri.ts'
import { type LoadState, createLruLoader } from './lru-loader.ts'

/** How many decoded sheets are kept once nobody draws them (builder's call). Sheets on screen are always kept. */
export const SPRITE_CACHE_MAX = 24

/**
 * Decodes a sheet's PNG into pixels held in memory. Skia would otherwise keep the compressed file and decode it
 * when first drawn, and again whenever its own cache drops the result; copying the pixels out once means showing
 * another frame of the sheet never decodes anything.
 */
function decode(uri: string): Promise<SkImage | null> {
  if (uri === '') return Promise.resolve(null)
  return loadData(uri, (data) => {
    const encoded = Skia.Image.MakeImageFromEncoded(data)
    if (encoded === null) return null
    const pixels = encoded.makeNonTextureImage()
    if (pixels === null) return encoded
    encoded.dispose()
    return pixels
  })
}

/** Sheets are known by the address of their PNG; a sheet whose address cannot be found is the empty key, which fails. */
const keyOf = (ref: SheetRef): string => assetUri(ref.image) ?? ''

const loader = createLruLoader<string, SkImage>({
  max: SPRITE_CACHE_MAX,
  load: decode,
  dispose: (image) => image.dispose()
})

/** Every sheet image is loaded once here and shared by all sprites that use it. */
export const spriteCache = {
  /** The decoded sheet, or null while it loads or when it cannot be loaded. */
  get: (ref: SheetRef): SkImage | null => loader.get(keyOf(ref)),
  state: (ref: SheetRef): LoadState => loader.state(keyOf(ref)),
  loadedCount: loader.loadedCount
}

/**
 * Keeps the given sheets loaded while the calling component is mounted and re-renders it when one arrives.
 * Read the images with `spriteCache.get` during render. Returns a number that changes whenever a load finishes.
 */
export function useSheetImages(refs: readonly (SheetRef | null | undefined)[]): number {
  const version = useSyncExternalStore(loader.subscribe, loader.version, loader.version)
  const keys = JSON.stringify([...new Set(refs.flatMap((ref) => (ref ? [keyOf(ref)] : [])))].sort())
  useEffect(() => {
    const held = JSON.parse(keys) as string[]
    for (const key of held) loader.retain(key)
    return () => {
      for (const key of held) loader.release(key)
    }
  }, [keys])
  return version
}
