import { memo, useState } from 'react'
import { Pressable, StyleSheet } from 'react-native'
import { liveRates } from '../../store/live-earnings.ts'
import { useGame } from '../../store/use-game.ts'
import { Text } from '../../ui/Text.tsx'
import { minTouch, spacing } from '../../ui/theme.ts'
import { earningsOf, earningsText } from './earnings-view.ts'

/** What `earningsText` says before the party is measured. */
const MEASURING = earningsText(null)

interface Props {
  partyId: string
}

/**
 * Phase 2 Task 2.3: the party's measured earnings on one line ("Base 1,240/h · Job 610/h · 85 kills/h · level in
 * 31 min"); a tap folds it to "Earnings ▸" and back. The selector returns the line itself, so it redraws only when
 * the words change. The watched party is measured from its own live events (the store's `live` window, fix 1);
 * another party from its background rates.
 */
export const EarningsLine = memo(function EarningsLine({ partyId }: Props) {
  const [collapsed, setCollapsed] = useState(false)
  const text = useGame((store) => {
    const party = store.state.parties[partyId]
    if (party === undefined) return MEASURING
    const live = store.live !== null && store.live.partyId === partyId ? liveRates(store.live, store.state.clockMs) : null
    return earningsText(earningsOf(party, store.state, store.data, live))
  })
  const shown = collapsed ? 'Earnings ▸' : text
  return (
    <Pressable
      testID="earnings-line"
      accessibilityRole="button"
      accessibilityLabel={collapsed ? 'Show earnings' : text === MEASURING ? 'Earnings: measuring' : `${text}. Tap to hide`}
      onPress={() => setCollapsed((value) => !value)}
      style={styles.line}
    >
      <Text kind="small" tone="onDark" numberOfLines={1}>{shown}</Text>
    </Pressable>
  )
})

const styles = StyleSheet.create({
  line: { minHeight: minTouch, justifyContent: 'center', paddingHorizontal: spacing.md }
})
