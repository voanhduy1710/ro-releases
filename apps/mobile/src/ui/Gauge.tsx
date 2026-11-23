import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'
import { useBoxSize } from './art.tsx'
import { ThreeSliceArt, trio } from './FrameArt.tsx'
import { gaugeFillWidth } from './gauge-math.ts'

export type GaugeKind = 'hp' | 'sp' | 'exp'

/** The fill art per kind. The client has no green or orange picture: `gauge_hp_*` and `gauge_exp_*` are recoloured
 *  copies of the red fill that the copy script prepares; SP is the client's own blue. */
const fillPrefix: Record<GaugeKind, string> = { hp: 'gauge_hp_', sp: 'gzeblue_', exp: 'gauge_exp_' }

interface Props {
  value: number
  max: number
  kind: GaugeKind
  /** `normal` is the client's gauge at 2× (18 px high); `mini` is 1× (9 px), for monsters in the scene. */
  size?: 'normal' | 'mini'
  style?: StyleProp<ViewStyle>
}

/** A gauge drawn from the client's pieces: a track and a coloured fill that is `value / max` of the track long. */
export function Gauge({ value, max, kind, size = 'normal', style }: Props) {
  const scale = size === 'normal' ? 2 : 1
  const { size: box, onLayout } = useBoxSize()
  const fill = box ? gaugeFillWidth(value, max, box.width, 8 * scale) : 0
  return (
    <View
      onLayout={onLayout}
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: Math.max(0, max), now: Math.max(0, Math.min(value, max)) }}
      aria-valuemin={0}
      aria-valuemax={Math.max(0, max)}
      aria-valuenow={Math.max(0, Math.min(value, max))}
      style={[styles.track, { height: 9 * scale }, style]}
    >
      {box ? <ThreeSliceArt pieces={trio('gze_bg_')} width={box.width} height={9 * scale} scale={scale} /> : null}
      {box && fill > 0 ? <ThreeSliceArt pieces={trio(fillPrefix[kind])} width={fill} height={8 * scale} scale={scale} y={scale} /> : null}
    </View>
  )
}

const styles = StyleSheet.create({ track: { alignSelf: 'stretch' } })
