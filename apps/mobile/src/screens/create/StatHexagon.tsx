import { Canvas, Path, Skia } from '@shopify/react-native-skia'
import { useMemo } from 'react'
import { StyleSheet, View } from 'react-native'
import type { Stats } from '@ro-idle/game-data'
import { Text } from '../../ui/Text.tsx'
import { HEXAGON_ORDER, hexagonCorner, statShape, type Point } from './create-form.ts'

/** The creation window's colours: a pale blue frame, a darker blue fill. */
const FRAME = '#6f86c6'
const FILL = '#7b97d1'
const LABEL_BG = '#c5d0ea'

function pathOf(points: readonly Point[]) {
  const builder = Skia.PathBuilder.Make()
  points.forEach((point, index) => (index === 0 ? builder.moveTo(point.x, point.y) : builder.lineTo(point.x, point.y)))
  builder.close()
  return builder.detach()
}

/**
 * The stat hexagon of the client's "Make Your Character" window: STR at the top, then VIT, LUK, INT, DEX and AGI
 * clockwise, the filled shape showing the stats the character starts with. It only shows them; it takes no touches.
 */
export function StatHexagon({ stats, rim, size }: { stats: Stats; rim: number; size: number }) {
  const centre = { x: size / 2, y: size / 2 }
  // Room around the rim for the corner labels.
  const radius = size / 2 - 26
  const key = HEXAGON_ORDER.map((stat) => stats[stat]).join(',')
  const paths = useMemo(() => {
    const ring = (fraction: number) => pathOf(HEXAGON_ORDER.map((_, index) => hexagonCorner(index, fraction, centre, radius)))
    const spokes = Skia.PathBuilder.Make()
    HEXAGON_ORDER.forEach((_, index) => {
      const corner = hexagonCorner(index, 1, centre, radius)
      spokes.moveTo(centre.x, centre.y)
      spokes.lineTo(corner.x, corner.y)
    })
    return { outer: ring(1), inner: ring(0.5), spokes: spokes.detach(), shape: pathOf(statShape(stats, rim, centre, radius)) }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` stands for the stats.
  }, [key, rim, size])

  return (
    <View style={{ width: size, height: size }} accessibilityLabel={`Stats: ${HEXAGON_ORDER.map((stat) => `${stat.toUpperCase()} ${stats[stat]}`).join(', ')}`}>
      <Canvas style={{ width: size, height: size }}>
        <Path path={paths.shape} color={FILL} />
        <Path path={paths.inner} color={FRAME} style="stroke" strokeWidth={1} opacity={0.5} />
        <Path path={paths.spokes} color={FRAME} style="stroke" strokeWidth={1} opacity={0.6} />
        <Path path={paths.outer} color={FRAME} style="stroke" strokeWidth={2} />
      </Canvas>
      {HEXAGON_ORDER.map((stat, index) => {
        const at = hexagonCorner(index, 1, centre, radius + 14)
        return (
          <View key={stat} pointerEvents="none" style={[styles.label, { left: at.x - 18, top: at.y - 10 }]}>
            <Text kind="small" style={styles.labelText}>
              {stat.toUpperCase()}
            </Text>
          </View>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  label: { position: 'absolute', width: 36, height: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: LABEL_BG, borderRadius: 3 },
  labelText: { fontWeight: '700', color: '#283c65' }
})
