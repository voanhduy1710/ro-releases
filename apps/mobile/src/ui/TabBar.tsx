import { Pressable, StyleSheet, View } from 'react-native'
import { ArtImage } from './art.tsx'
import { Badge } from './Badge.tsx'
import { Text } from './Text.tsx'
import { colors, minTouch, spacing, type Look } from './theme.ts'

export interface TabBarItem {
  key: string
  label: string
  /** The client's menu icon: `battle`, `party`, `status`, `equip`, `item`, `option`, `shop`, `map` or `skill`. */
  icon: string
  /** A count drawn on the icon's corner; nothing for 0 or none. */
  badge?: number
  /** Colour of the badge: red by default, amber for "waiting" counts. */
  badgeTone?: 'bad' | 'warn' | 'info'
  /** Something is wrong behind this tab: a "!" on the icon, and these words for a screen reader. */
  alert?: string | null
}

interface Props {
  items: TabBarItem[]
  activeKey: string
  onSelect: (key: string) => void
  /** Still accepted from older callers; the bar is the same flat bar in both looks. */
  variant?: Look
  /** Space under the bar for a phone's gesture area. */
  bottomInset?: number
}

/** The bottom navigation: the client's menu icons (the pressed picture and an accent line mark the current one) on
 *  one flat bar, 64 px high. */
export function TabBar({ items, activeKey, onSelect, bottomInset = 0 }: Props) {
  return (
    <View testID="tab-bar" accessibilityRole="tablist" style={[styles.bar, { height: 64 + bottomInset, paddingBottom: bottomInset }]}>
      {items.map((item) => (
        <NavItem key={item.key} item={item} active={item.key === activeKey} onSelect={onSelect} />
      ))}
    </View>
  )
}

function NavItem({ item, active, onSelect }: { item: TabBarItem; active: boolean; onSelect: (key: string) => void }) {
  const badged = item.badge !== undefined && item.badge > 0
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityLabel={item.alert ? `${item.label}, ${item.alert}` : badged ? `${item.label}, ${item.badge} new` : item.label}
      accessibilityState={{ selected: active }}
      aria-selected={active}
      onPress={() => onSelect(item.key)}
      style={styles.item}
    >
      {active ? <View style={styles.marker} /> : null}
      <View>
        <ArtImage name={`menu_bt_${item.icon}${active ? '_press' : ''}`} />
        {item.alert || badged ? (
          <View pointerEvents="none" style={styles.badge}>{item.alert ? <Badge label="!" /> : <Badge count={item.badge} tone={item.badgeTone} />}</View>
        ) : null}
      </View>
      <Text kind="small" style={{ color: colors.tabBar.text, fontWeight: active ? '700' : '400' }} numberOfLines={1}>
        {item.label}
      </Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', backgroundColor: colors.panel, borderTopWidth: 1, borderTopColor: colors.tabBar.flatLine },
  item: { flex: 1, minHeight: minTouch, alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  marker: { position: 'absolute', top: 0, left: '24%', right: '24%', height: 3, backgroundColor: colors.accent, borderBottomLeftRadius: 3, borderBottomRightRadius: 3 },
  badge: { position: 'absolute', top: -spacing.sm, right: -spacing.lg }
})
