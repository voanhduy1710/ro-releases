import { AlphaType, ColorType, type SkImage, Skia, loadData } from '@shopify/react-native-skia'
import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { dyePixels, type SheetRef } from '../data/asset-lookup.ts'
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

/** Reads an image's pixels as unpremultiplied RGBA bytes, or null when the platform cannot. */
function rgbaOf(image: SkImage, y = 0, height = image.height()): Uint8Array | null {
  const pixels = image.readPixels(0, y, { width: image.width(), height, colorType: ColorType.RGBA_8888, alphaType: AlphaType.Unpremul })
  // CanvasKit on web may hand back another typed array over the same bytes.
  return ArrayBuffer.isView(pixels) ? new Uint8Array(pixels.buffer, pixels.byteOffset, pixels.byteLength) : null
}

/**
 * A sheet in a client dye (stage 6 Task 8): the sheet, its palette-slot mask and the dye's row of the palette strip
 * are decoded, and every pixel with a slot takes the dye's colour for it (`dyePixels`). Anything that does not fit
 * (a missing file, a mask of another size, a row past the strip) draws the sheet in its own colours.
 */
async function decodeDyed(uri: string, maskUri: string, paletteUri: string, row: number): Promise<SkImage | null> {
  const [base, mask, strip] = await Promise.all([decode(uri), decode(maskUri), decode(paletteUri)])
  try {
    if (base === null || mask === null || strip === null) return base
    const width = base.width()
    const height = base.height()
    if (mask.width() !== width || mask.height() !== height || strip.width() !== 256 || row < 0 || row >= strip.height()) return base
    const pixels = rgbaOf(base)
    const slots = rgbaOf(mask)
    const palette = rgbaOf(strip, row, 1)
    if (pixels === null || slots === null || palette === null) return base
    const info = { width, height, colorType: ColorType.RGBA_8888, alphaType: AlphaType.Unpremul }
    const bytes = Skia.Data.fromBytes(dyePixels(pixels, slots, palette))
    const dyed = Skia.Image.MakeImage(info, bytes, width * 4)
    bytes.dispose?.()
    if (dyed === null) return base
    base.dispose()
    return dyed
  } catch {
    return base
  } finally {
    mask?.dispose()
    strip?.dispose()
  }
}

/** A dyed sheet's key holds the four parts `decodeDyed` needs, joined by a character no address contains. */
const DYE_SEPARATOR = '|'

function load(key: string): Promise<SkImage | null> {
  const [uri = '', maskUri, paletteUri, row] = key.split(DYE_SEPARATOR)
  return maskUri === undefined || paletteUri === undefined ? decode(uri) : decodeDyed(uri, maskUri, paletteUri, Number(row))
}

/**
 * Sheets are known by the address of their PNG, and a dyed sheet also by its mask, palette strip and row; a sheet
 * whose address cannot be found is the empty key, which fails. A dye whose files cannot be found draws plain.
 */
export function keyOf(ref: SheetRef): string {
  const uri = assetUri(ref.image) ?? ''
  if (uri === '' || ref.dye === undefined) return uri
  const maskUri = assetUri(ref.dye.indices)
  const paletteUri = assetUri(ref.dye.palette)
  return maskUri === null || paletteUri === null
    ? uri
    : [uri, maskUri, paletteUri, String(ref.dye.row)].join(DYE_SEPARATOR)
}

const loader = createLruLoader<string, SkImage>({
  max: SPRITE_CACHE_MAX,
  load,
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
 * How long a hold taken during render lasts if its render is never committed (React dropped it). A committed render
 * hands its hold over to the effect's long before this.
 */
const RENDER_HOLD_MS = 30_000

/**
 * Holds sheets from a render until that render's effects take over. Returns the function that lets go, which may be
 * called more than once; if nobody calls it (a render React threw away), the hold lets go by itself later.
 */
function holdFromRender(keys: readonly string[]): () => void {
  for (const key of keys) loader.retain(key)
  let held = true
  const letGo = () => {
    if (!held) return
    held = false
    clearTimeout(timer)
    for (const key of keys) loader.release(key)
  }
  const timer = setTimeout(letGo, RENDER_HOLD_MS)
  return letGo
}

/**
 * Keeps the given sheets loaded while the calling component is mounted and re-renders it when one arrives.
 * Read the images with `spriteCache.get` during render. Returns a number that changes whenever a load finishes.
 *
 * The sheets are held from the render on, not only from the effect: a canvas reads the images during render and
 * draws them after its effects, and a load that finished in between could otherwise free an image the canvas still
 * draws ("Cannot pass deleted object as a pointer of type sk_sp<Image>" on web).
 */
export function useSheetImages(refs: readonly (SheetRef | null | undefined)[]): number {
  const version = useSyncExternalStore(loader.subscribe, loader.version, loader.version)
  const keys = JSON.stringify([...new Set(refs.flatMap((ref) => (ref ? [keyOf(ref)] : [])))].sort())
  const renderHold = useMemo(() => holdFromRender(JSON.parse(keys) as string[]), [keys])
  useEffect(() => {
    const held = JSON.parse(keys) as string[]
    for (const key of held) loader.retain(key)
    renderHold()
    return () => {
      for (const key of held) loader.release(key)
    }
  }, [keys, renderHold])
  return version
}
