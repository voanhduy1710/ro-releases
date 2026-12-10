import { useState } from 'react'
import { colors } from '../../ui/theme.ts'
import { Image, Pressable, StyleSheet, Text, View } from 'react-native'
import { assetIndex } from '../../data/asset-index.ts'
import { mapPlaceName } from '../../data/map-names.ts'

/** Simulation locations are maps, not tile coordinates: the dot marks the party on this map. */
export function Minimap({ map }: { map: string }) {
  const [open, setOpen] = useState(true)
  const [failed, setFailed] = useState<number | null>(null)
  const found = assetIndex.minimap?.(map) ?? null
  const source = found === failed ? null : found
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={open ? 'Hide minimap' : 'Show minimap'} accessibilityState={{ expanded: open }} aria-expanded={open} onPress={() => setOpen(!open)} style={styles.corner} testID="fight-minimap-toggle">
      <Text numberOfLines={1} style={styles.label}>{open ? mapPlaceName(map) : 'Map +'}</Text>
      {open ? <View pointerEvents="none" style={styles.map} testID="fight-minimap">
        {source === null ? <View style={styles.road} /> : <Image source={source} onError={() => setFailed(source)} resizeMode="contain" style={{ position: 'absolute', left: 0, top: 0, width: 74, height: 58 }} />}
        <View accessibilityLabel="Party" style={styles.dot} />
      </View> : null}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  corner: { position: 'absolute', top: 4, right: 4, width: 76, borderWidth: 1, borderColor: colors.minimap.border, backgroundColor: colors.minimap.bg },
  label: { fontSize: 12, lineHeight: 16, textAlign: 'center', color: colors.minimap.border },
  map: { width: 74, height: 58, backgroundColor: colors.minimap.map, overflow: 'hidden' },
  road: { position: 'absolute', top: 26, width: 74, height: 8, backgroundColor: colors.minimap.road, borderColor: colors.minimap.roadEdge, borderTopWidth: 1, borderBottomWidth: 1 },
  dot: { position: 'absolute', left: 34, top: 26, width: 6, height: 6, borderWidth: 1, borderColor: colors.minimap.dotBorder, backgroundColor: colors.minimap.dot }
})
