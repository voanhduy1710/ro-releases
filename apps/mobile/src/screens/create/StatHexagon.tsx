import { Canvas, Path, Skia } from '@shopify/react-native-skia'
import { colors } from '../../ui/theme.ts'
import { useMemo } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import type { Stat, Stats } from '@ro-idle/game-data'
import { Text } from '../../ui/Text.tsx'
import { HEXAGON_ORDER, hexagonCorner, statShape, type Point } from './create-form.ts'

/** The creation window's colours: a pale blue frame, a darker blue fill. */
const FRAME = colors.hexFrame
const FILL = colors.hexFill
const LABEL_BG = colors.statLabel

function pathOf(points: readonly Point[]) {
  const builder = Skia.PathBuilder.Make()
  points.forEach((point, index) => (index === 0 ? builder.moveTo(point.x, point.y) : builder.lineTo(point.x, point.y)))
  builder.close()
  return builder.detach()
}

/**
 * The stat hexagon of the client's "Make Your Character" window: STR at the top, then VIT, LUK, INT, DEX and AGI
 * clockwise. Owner 2026-12-01: each triangular label raises its stat, with a 44 dp touch area.
 */
export function StatHexagon({ stats, rim, size, onRaise, canRaise }: { stats: Stats; rim: number; size: number; onRaise: (stat: Stat) => void; canRaise: (stat: Stat) => boolean }) {
  const centre = { x: size / 2, y: size / 2 }
  // Room around the rim for the corner labels.
  const radius = size / 2 - 34
  const key = HEXAGON_ORDER.map((stat) => stats[stat]).join(',')
  const paths = useMemo(() => {
    const ring = (fraction: number) => pathOf(HEXAGON_ORDER.map((_, index) => hexagonCorner(index, fraction, centre, radius)))
    const spokes = Skia.PathBuilder.Make()
    HEXAGON_ORDER.forEach((_, index) => {
      const corner = hexagonCorner(index, 1, centre, radius)
      spokes.moveTo(centre.x, centre.y)
      spokes.lineTo(corner.x, corner.y)
    })
    const buttons = HEXAGON_ORDER.map((_, index) => {
      const at = hexagonCorner(index, 1, centre, radius + 10)
      const angle = index * Math.PI / 3
      return pathOf([{ x: -21, y: -15 }, { x: 21, y: -15 }, { x: 0, y: 21 }].map((p) => ({
        x: at.x + p.x * Math.cos(angle) - p.y * Math.sin(angle),
        y: at.y + p.x * Math.sin(angle) + p.y * Math.cos(angle)
      })))
    })
    return { outer: ring(1), inner: ring(0.5), spokes: spokes.detach(), shape: pathOf(statShape(stats, rim, centre, radius)), buttons }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` stands for the stats.
  }, [key, rim, size])

  return (
    <View testID="hexagon" style={{ width: size, height: size }} accessibilityLabel={`Stats: ${HEXAGON_ORDER.map((stat) => `${stat.toUpperCase()} ${stats[stat]}`).join(', ')}`}>
      <Canvas style={{ width: size, height: size }}>
        <Path path={paths.shape} color={FILL} />
        <Path path={paths.inner} color={FRAME} style="stroke" strokeWidth={1} opacity={0.5} />
        <Path path={paths.spokes} color={FRAME} style="stroke" strokeWidth={1} opacity={0.6} />
        <Path path={paths.outer} color={FRAME} style="stroke" strokeWidth={2} />
        {paths.buttons.map((path, index) => <Path key={index} path={path} color={LABEL_BG} opacity={canRaise(HEXAGON_ORDER[index]!) ? 1 : 0.4} />)}
      </Canvas>
      {HEXAGON_ORDER.map((stat, index) => {
        const at = hexagonCorner(index, 1, centre, radius + 10)
        return (
          <Pressable key={stat} accessibilityRole="button" accessibilityLabel={`Raise ${stat.toUpperCase()}`} accessibilityState={{ disabled: !canRaise(stat) }} disabled={!canRaise(stat)} onPress={() => onRaise(stat)} testID={`hex-${stat}`} style={[styles.label, { left: at.x - 22, top: at.y - 22 }]}>
            <Text kind="small" style={styles.labelText}>
              {stat.toUpperCase()}
            </Text>
          </Pressable>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  label: { position: 'absolute', width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  labelText: { fontWeight: '700', color: colors.roNavy }
})
