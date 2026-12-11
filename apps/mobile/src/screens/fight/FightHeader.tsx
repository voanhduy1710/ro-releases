import { memo } from 'react'
import { StyleSheet, View } from 'react-native'
import { mapPlaceName } from '../../data/map-names.ts'
import { useGame } from '../../store/use-game.ts'
import { Text } from '../../ui/Text.tsx'
import { spacing } from '../../ui/theme.ts'
import { placeLine } from './home-view.ts'

/**
 * Phase 2 Task 2.5: the one place line under the party chips: "Payon Field 03 · 3 members", or on the way
 * "→ Payon Field 03 · 3 min · 3 members". The selector returns the line itself, so it draws again only when the
 * words change.
 */
export const FightHeader = memo(function FightHeader({ partyId }: { partyId: string }) {
  const line = useGame((store) => {
    const party = store.state.parties[partyId]
    return party === undefined ? '' : placeLine(party, store.state.clockMs, mapPlaceName)
  })
  return (
    <View style={styles.box}>
      <Text kind="label" tone="onDark" numberOfLines={1} testID="place-line">
        {line}
      </Text>
    </View>
  )
})

const styles = StyleSheet.create({
  box: { paddingHorizontal: spacing.md, paddingBottom: spacing.sm }
})
