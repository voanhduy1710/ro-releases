import { useEffect, useRef } from 'react'
import { colors } from '../../ui/theme.ts'
import { Animated, AppState, Image, View } from 'react-native'
import { assetIndex } from '../../data/asset-index.ts'
import { spriteNowMs } from '../../render/sprite-clock.ts'
import { travelOffset } from '../../render/scene-motion.ts'

/**
 * The fight backdrop (stage 6 Task 9): the map's ground seen from above, drawn behind the sprites and cropped to
 * fill the scene. A map without one, or a picture that fails to load, leaves the scene's plain colour showing.
 */
export function Background({ map, width, height, travelling = false }: { map: string; width: number; height: number; travelling?: boolean }) {
  const offset = useRef(new Animated.Value(0)).current
  useEffect(() => {
    offset.setValue(0)
    if (!travelling) return undefined
    const startedAtMs = spriteNowMs()
    let frame = 0
    let active = AppState.currentState !== 'background' && AppState.currentState !== 'inactive'
    // Reuse this callback; only a scalar changes on frames, with no React renders or game-clock reads.
    const tick = () => {
      offset.setValue(-travelOffset(spriteNowMs() - startedAtMs, width * 2))
      if (active) frame = requestAnimationFrame(tick)
    }
    const subscription = AppState.addEventListener('change', (state) => {
      cancelAnimationFrame(frame)
      active = state !== 'background' && state !== 'inactive'
      if (active) frame = requestAnimationFrame(tick)
    })
    if (active) frame = requestAnimationFrame(tick)
    return () => { active = false; cancelAnimationFrame(frame); subscription.remove() }
  }, [map, width, travelling, offset])
  const source = assetIndex.background(map)
  if (!travelling && source === null) return null
  // Mirror the middle tile: the extracted ground is a map crop, so repeating it directly makes a hard seam.
  if (travelling) return <Animated.View testID="fight-ground-scroll" pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width: width * 3, height, flexDirection: 'row', transform: [{ translateX: offset }] }}>
    {[0, 1, 2].map((tile) => source === null ? <View key={tile} style={{ width, height, backgroundColor: colors.scene.grass }}>
      <View style={{ position: 'absolute', top: height * 0.55, left: 0, width, height: 36, backgroundColor: colors.scene.road, borderColor: colors.scene.roadEdge, borderTopWidth: 2, borderBottomWidth: 2 }} />
      <View style={{ position: 'absolute', top: height * 0.55 + 12, left: width / 3, width: 24, height: 3, backgroundColor: colors.scene.roadMark }} />
    </View> : <Image key={tile} source={source} resizeMode="cover" style={{ width, height, transform: [{ scaleX: tile === 1 ? -1 : 1 }] }} />)}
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
