import { Pressable, ScrollView, StyleSheet, View } from 'react-native'
import { Text } from './Text.tsx'
import { colors, minTouch, radius, spacing } from './theme.ts'

export interface SegmentedItem {
  key: string
  label: string
  badge?: number | null
  testID?: string
}

interface Props {
  items: SegmentedItem[]
  activeKey: string
  onSelect: (key: string) => void
  variant?: 'underline' | 'segment'
}

/** One flat row of tabs for every screen section: underline row that scrolls sideways, or a two-part pill switch. */
export function SegmentedTabs({ items, activeKey, onSelect, variant = 'underline' }: Props) {
  if (variant === 'segment') {
    return (
      <View style={styles.segment}>
        {items.map((item, index) => {
          const active = item.key === activeKey
          return (
            <Pressable
              key={item.key}
              accessibilityRole="tab"
              aria-selected={active}
              accessibilityState={{ selected: active }}
              testID={item.testID}
              onPress={() => onSelect(item.key)}
              style={[styles.segmentItem, index > 0 && styles.segmentDivider, active && styles.segmentActive]}
            >
              <Text kind="label" tone={active ? 'onDark' : 'normal'} numberOfLines={1}>{item.label}</Text>
              <BadgePill value={item.badge} />
            </Pressable>
          )
        })}
      </View>
    )
  }
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.scroll} contentContainerStyle={styles.row}>
      {items.map((item) => {
        const active = item.key === activeKey
        return (
          <Pressable
            key={item.key}
            accessibilityRole="tab"
            aria-selected={active}
            accessibilityState={{ selected: active }}
            testID={item.testID}
            onPress={() => onSelect(item.key)}
            style={[styles.tab, { borderBottomColor: active ? colors.accent : 'transparent' }]}
          >
            <Text kind="label" tone={active ? 'normal' : 'muted'} style={{ fontWeight: active ? '700' : '400' }} numberOfLines={1}>{item.label}</Text>
            <BadgePill value={item.badge} />
          </Pressable>
        )
      })}
    </ScrollView>
  )
}

// Task 1.4 swaps this for the shared Badge.
function BadgePill({ value }: { value: number | null | undefined }) {
  if (!value || value <= 0) return null
  return (
    <View style={styles.badge}>
      <Text kind="small" tone="onDark">{value > 99 ? '99+' : String(value)}</Text>
    </View>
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
    paddingHorizontal: spacing.lg,
    borderBottomWidth: 3
  },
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
  segmentActive: { backgroundColor: colors.chipSelected },
  badge: {
    minWidth: 20,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.chip,
    backgroundColor: colors.bad,
    alignItems: 'center'
  }
})
