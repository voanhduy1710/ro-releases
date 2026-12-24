import { useState } from 'react'
import { colors } from '../../ui/theme.ts'
import { Image, Pressable, StyleSheet, Text, View } from 'react-native'
import { assetIndex } from '../../data/asset-index.ts'
import { mapPlaceName } from '../../data/map-names.ts'

/** Simulation locations are maps, not tile coordinates: the dot marks the party on this map. */
export function Minimap({ map }: { map: string }) {
  const [open, setOpen] = useState(true)
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={open ? 'Hide minimap' : 'Show minimap'} accessibilityState={{ expanded: open }} aria-expanded={open} onPress={() => setOpen(!open)} style={[styles.corner, open ? styles.framed : styles.hidden]} testID="fight-minimap-toggle">
      <Text numberOfLines={2} style={[styles.label, open ? null : [styles.framed, styles.hiddenLabel]]}>{open ? mapPlaceName(map) : 'Map +'}</Text>
      {open ? <MinimapPicture map={map} party testID="fight-minimap" /> : null}
    </Pressable>
  )
}

/** The map's own minimap art (a drawn road when the art is missing), with the party's dot when `party` is set. */
export function MinimapPicture({ map, party = false, testID }: { map: string; party?: boolean; testID?: string }) {
  const [failed, setFailed] = useState<number | null>(null)
  const found = assetIndex.minimap?.(map) ?? null
  const source = found === failed ? null : found
  return (
    <View pointerEvents="none" style={styles.map} testID={testID}>
      {source === null ? <View style={styles.road} /> : <Image source={source} onError={() => setFailed(source)} resizeMode="contain" style={{ position: 'absolute', left: 0, top: 0, width: 74, height: 58 }} />}
      {party ? <View accessibilityLabel="Party" style={styles.dot} /> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  // Top left: the monsters come in from the right, and no member's home is behind it (`MAP_CORNER`, fight-layout.ts).
  corner: { position: 'absolute', top: 2, left: 2, width: 76 },
  framed: { borderWidth: 1, borderColor: colors.minimap.border, backgroundColor: colors.minimap.bg },
  // Hidden, it shows a small label but keeps a finger's room to tap.
  hidden: { width: 56, minHeight: 44 },
  hiddenLabel: { width: 48 },
  label: { fontSize: 12, lineHeight: 16, textAlign: 'center', color: colors.minimap.border },
  map: { width: 74, height: 58, backgroundColor: colors.minimap.map, overflow: 'hidden' },
  road: { position: 'absolute', top: 26, width: 74, height: 8, backgroundColor: colors.minimap.road, borderColor: colors.minimap.roadEdge, borderTopWidth: 1, borderBottomWidth: 1 },
  dot: { position: 'absolute', left: 34, top: 26, width: 6, height: 6, borderWidth: 1, borderColor: colors.minimap.dotBorder, backgroundColor: colors.minimap.dot }
})
