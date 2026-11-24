import { Image } from 'react-native'
import { assetIndex } from '../../data/asset-index.ts'

/**
 * The fight backdrop (stage 6 Task 9): the map's ground seen from above, drawn behind the sprites and cropped to
 * fill the scene. A map without one, or a picture that fails to load, leaves the scene's plain colour showing.
 */
export function Background({ map, width, height }: { map: string; width: number; height: number }) {
  const source = assetIndex.background(map)
  if (source === null) return null
  return (
    <Image
      testID="fight-background"
      source={source}
      resizeMode="cover"
      style={{ position: 'absolute', left: 0, top: 0, width, height }}
    />
  )
}
