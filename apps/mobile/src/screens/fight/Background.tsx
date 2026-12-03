import { useEffect, useRef } from 'react'
import { Animated, Easing, Image, Platform, View } from 'react-native'
import { assetIndex } from '../../data/asset-index.ts'

/**
 * The fight backdrop (stage 6 Task 9): the map's ground seen from above, drawn behind the sprites and cropped to
 * fill the scene. A map without one, or a picture that fails to load, leaves the scene's plain colour showing.
 */
export function Background({ map, width, height, travelling = false }: { map: string; width: number; height: number; travelling?: boolean }) {
  const offset = useRef(new Animated.Value(0)).current
  useEffect(() => {
    offset.setValue(0)
    if (!travelling) return undefined
    // Linear tile travel at 35 px/s. Animated runs independently of React/game ticks.
    const scroll = Animated.loop(Animated.timing(offset, { toValue: -width, duration: width / 0.035, easing: Easing.linear, useNativeDriver: Platform.OS !== 'web', isInteraction: false }))
    scroll.start()
    return () => scroll.stop()
  }, [map, width, travelling, offset])
  const source = assetIndex.background(map)
  if (!travelling && source === null) return null
  if (travelling) return <Animated.View testID="fight-ground-scroll" pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width: width * 2, height, flexDirection: 'row', transform: [{ translateX: offset }] }}>
    {[0, 1].map((tile) => source === null ? <View key={tile} style={{ width, height, backgroundColor: '#6fa84a' }}>
      <View style={{ position: 'absolute', top: height * 0.55, left: 0, width, height: 36, backgroundColor: '#9ca16a', borderColor: '#838f57', borderTopWidth: 2, borderBottomWidth: 2 }} />
      <View style={{ position: 'absolute', top: height * 0.55 + 12, left: width / 3, width: 24, height: 3, backgroundColor: '#b4b17c' }} />
    </View> : <Image key={tile} source={source} resizeMode="cover" style={{ width, height }} />)}
  </Animated.View>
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
