import { Pressable, StyleSheet, View } from 'react-native'
import { ArtImage, useBoxSize } from './art.tsx'
import { ThreeSliceArt, trio } from './FrameArt.tsx'
import { useLook } from './look.tsx'
import { Text } from './Text.tsx'
import { colors, type Look } from './theme.ts'

export interface TabBarItem {
  key: string
  label: string
  /** The client's menu icon: `battle`, `party`, `status`, `equip`, `item`, `option`, `shop`, `map` or `skill`. */
  icon: string
}

interface Props {
  items: TabBarItem[]
  activeKey: string
  onSelect: (key: string) => void
  variant?: Look
  /** Space under the bar for a phone's gesture area. */
  bottomInset?: number
}

/** The bottom navigation: the client's menu icons (the pressed picture marks the current one), 64 px high. */
export function TabBar({ items, activeKey, onSelect, variant, bottomInset = 0 }: Props) {
  const look = useLook(variant)
  return (
    <View style={[styles.bar, look === 'a' ? styles.barArt : styles.barFlat, { height: 64 + bottomInset, paddingBottom: bottomInset + (look === 'a' ? 4 : 0) }]}>
      {items.map((item) => (
        <NavItem key={item.key} item={item} active={item.key === activeKey} look={look} onSelect={onSelect} />
      ))}
    </View>
  )
}

function NavItem({ item, active, look, onSelect }: { item: TabBarItem; active: boolean; look: Look; onSelect: (key: string) => void }) {
  const { size, onLayout } = useBoxSize()
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      onPress={() => onSelect(item.key)}
      onLayout={onLayout}
      style={styles.item}
    >
      {look === 'a' && size ? <ThreeSliceArt pieces={trio(`btn_${active ? 'press' : 'out'}_`)} width={size.width} height={size.height} scale={2} /> : null}
      {look === 'b' && active ? <View style={styles.marker} /> : null}
      <ArtImage name={`menu_bt_${item.icon}${active ? '_press' : ''}`} />
      <Text kind="small" style={{ color: colors.tabBar.text, fontWeight: active ? '700' : '400' }} numberOfLines={1}>
        {item.label}
      </Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row' },
  barArt: { padding: 4, paddingBottom: 4, gap: 3, backgroundColor: colors.tabBar.art, borderTopWidth: 2, borderTopColor: colors.tabBar.artLine },
  barFlat: { backgroundColor: colors.panel, borderTopWidth: 1, borderTopColor: colors.tabBar.flatLine },
  item: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 1 },
  marker: { position: 'absolute', top: 0, left: '24%', right: '24%', height: 3, backgroundColor: colors.accent, borderBottomLeftRadius: 3, borderBottomRightRadius: 3 }
})
