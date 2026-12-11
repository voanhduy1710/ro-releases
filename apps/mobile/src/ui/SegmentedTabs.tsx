import { useEffect, useRef, type ComponentRef } from 'react'
import { Pressable, ScrollView, StyleSheet, View } from 'react-native'
import { Badge } from './Badge.tsx'
import { FadeMark } from './motion.tsx'
import { Text } from './Text.tsx'
import { colors, minTouch, radius, spacing } from './theme.ts'

export interface SegmentedItem {
  key: string
  label: string
  badge?: number | null
  /** Colour of the badge: red by default, amber for "waiting" counts. */
  badgeTone?: 'bad' | 'warn' | 'info'
  testID?: string
}

interface Props {
  items: SegmentedItem[]
  activeKey: string
  onSelect: (key: string) => void
  variant?: 'underline' | 'segment'
}

/** What a screen reader says for a tab: its label, and the badge count when there is one ("Status, 81 new"). */
function tabName(item: SegmentedItem): string {
  return item.badge != null && item.badge > 0 ? `${item.label}, ${item.badge} new` : item.label
}

/** One flat row of tabs for every screen section: underline row that scrolls sideways, or a two-part pill switch.
 *  Every tab uses the same font weight (the active one shows by colour and underline), so the row never jitters. */
export function SegmentedTabs({ items, activeKey, onSelect, variant = 'underline' }: Props) {
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null)
  const places = useRef(new Map<string, number>())
  const bringIntoView = (key: string) => {
    const x = places.current.get(key)
    if (x !== undefined) scroll.current?.scrollTo({ x: Math.max(0, x - spacing.xl), animated: false })
  }
  useEffect(() => { bringIntoView(activeKey) }, [activeKey])

  if (variant === 'segment') {
    return (
      <View accessibilityRole="tablist" style={styles.segment}>
        {items.map((item, index) => {
          const active = item.key === activeKey
          return (
            <Pressable
              key={item.key}
              accessibilityRole="tab"
              accessibilityLabel={tabName(item)}
              aria-selected={active}
              accessibilityState={{ selected: active }}
              testID={item.testID}
              onPress={() => onSelect(item.key)}
              style={[styles.segmentItem, index > 0 && styles.segmentDivider]}
            >
              <FadeMark on={active} style={styles.segmentFill} />
              <Text kind="label" style={active ? styles.segmentActiveText : null} numberOfLines={1}>{item.label}</Text>
              <Badge count={item.badge} tone={item.badgeTone} />
            </Pressable>
          )
        })}
      </View>
    )
  }
  return (
    <ScrollView ref={scroll} horizontal showsHorizontalScrollIndicator={false} style={styles.scroll} contentContainerStyle={styles.row}>
      <View accessibilityRole="tablist" style={styles.row}>
        {items.map((item) => {
          const active = item.key === activeKey
          return (
            <Pressable
              key={item.key}
              accessibilityRole="tab"
              accessibilityLabel={tabName(item)}
              aria-selected={active}
              accessibilityState={{ selected: active }}
              testID={item.testID}
              onPress={() => onSelect(item.key)}
              onLayout={(event) => {
                places.current.set(item.key, event.nativeEvent.layout.x)
                if (active) bringIntoView(item.key)
              }}
              style={styles.tab}
            >
              <Text kind="label" tone={active ? 'normal' : 'muted'} style={styles.tabText} numberOfLines={1}>{item.label}</Text>
              <Badge count={item.badge} tone={item.badgeTone} />
              <FadeMark on={active} style={styles.underline} />
            </Pressable>
          )
        })}
      </View>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 0, marginBottom: spacing.md },
  row: { flexDirection: 'row', flexWrap: 'nowrap', gap: spacing.md },
  tab: {
    flexShrink: 0,
    minHeight: minTouch,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg
  },
  underline: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 3, backgroundColor: colors.accent },
  tabText: { fontWeight: '700' },
  segment: {
    flexDirection: 'row',
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.chip,
    overflow: 'hidden',
    marginBottom: spacing.md
  },
  segmentItem: {
    flex: 1,
    minHeight: minTouch,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md
  },
  segmentDivider: { borderLeftWidth: 1, borderLeftColor: colors.line },
  segmentFill: { ...StyleSheet.absoluteFill, backgroundColor: colors.chipSelected },
  segmentActiveText: { color: colors.white }
})
