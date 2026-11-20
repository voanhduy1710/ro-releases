import { AssetRegistry, Image, Platform } from 'react-native'

/**
 * What `require('x.png')` gives. On Android it is a number (a Metro asset id). On web Expo gives an object that
 * already holds the address, although the generated asset index types every image as a number.
 */
export type BundledImage = number | string | { uri: string }

/**
 * The address a bundled image can be fetched from; null when it cannot be worked out.
 *
 * Skia has its own helper for this, but on web it looks a numeric id up in a second copy of the asset registry
 * that holds nothing, and throws; so the address is always worked out here and Skia is handed a plain string.
 */
export function assetUri(image: BundledImage): string | null {
  if (typeof image === 'string') return image
  if (typeof image === 'object') return image.uri
  if (Platform.OS !== 'web') return Image.resolveAssetSource(image)?.uri ?? null
  const asset = AssetRegistry.getAssetByID(image)
  return asset ? `${asset.httpServerLocation}/${asset.name}.${asset.type}` : null
}
