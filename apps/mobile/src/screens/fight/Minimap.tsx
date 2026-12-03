import { useState } from 'react'
import { Image, Pressable, StyleSheet, Text, View } from 'react-native'
import { assetIndex } from '../../data/asset-index.ts'

/** Simulation locations are maps, not tile coordinates: the dot marks the party on this map. */
export function Minimap({ map }: { map: string }) {
  const [open, setOpen] = useState(true)
  const [failed, setFailed] = useState<number | null>(null)
  const found = assetIndex.minimap?.(map) ?? null
  const source = found === failed ? null : found
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={open ? 'Hide minimap' : 'Show minimap'} accessibilityState={{ expanded: open }} aria-expanded={open} onPress={() => setOpen(!open)} style={styles.corner} testID="fight-minimap-toggle">
      <Text numberOfLines={1} style={styles.label}>{open ? map : 'Map +'}</Text>
      {open ? <View pointerEvents="none" style={styles.map} testID="fight-minimap">
        {source === null ? <View style={styles.road} /> : <Image source={source} onError={() => setFailed(source)} resizeMode="contain" style={{ position: 'absolute', left: 0, top: 0, width: 74, height: 58 }} />}
        <View accessibilityLabel="Party" style={styles.dot} />
      </View> : null}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  corner: { position: 'absolute', top: 4, right: 4, width: 76, borderWidth: 1, borderColor: '#243354', backgroundColor: '#e1e6f0' },
  label: { fontSize: 9, lineHeight: 13, textAlign: 'center', color: '#243354' },
  map: { width: 74, height: 58, backgroundColor: '#42533b', overflow: 'hidden' },
  road: { position: 'absolute', top: 26, width: 74, height: 8, backgroundColor: '#7b825c', borderColor: '#a2a477', borderTopWidth: 1, borderBottomWidth: 1 },
  dot: { position: 'absolute', left: 34, top: 26, width: 6, height: 6, borderWidth: 1, borderColor: '#163124', backgroundColor: '#63ff87' }
})
