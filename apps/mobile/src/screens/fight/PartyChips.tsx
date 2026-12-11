import { memo } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { gameStore, useGame } from '../../store/use-game.ts'
import { Chip } from '../../ui/Chip.tsx'
import { Text } from '../../ui/Text.tsx'
import { spacing } from '../../ui/theme.ts'
import { partyIds, partyLabel } from '../party/party-rows.ts'
import { priceText } from '../roster/roster-cells.ts'
import { partyStateTag, type StateTag } from './home-view.ts'

interface ChipRow {
  id: string
  name: string
  tag: StateTag
}

/**
 * Each party as `id|name|tag|tone`, one string, so the chips draw again only when a party, a name or what it is
 * doing changes (not on every tick of the fight).
 */
function useChipRows(): ChipRow[] {
  const joined = useGame((store) =>
    partyIds(store.state)
      .map((id) => {
        const party = store.state.parties[id]!
        const tag = partyStateTag(party, store.data)
        return [id, partyLabel(party), tag.text, tag.tone].join('\u0001')
      })
      .join('\u0002')
  )
  if (joined === '') return []
  return joined.split('\u0002').map((row) => {
    const [id = '', name = '', text = '', tone = 'info'] = row.split('\u0001')
    return { id, name, tag: { text, tone } as StateTag }
  })
}

/**
 * Phase 2 Task 2.5: every party across the top of the Fight home, always shown, each with what it is doing (a held
 * one in red); the account's zeny at the right. A tap only changes which party is watched: it sends no command.
 */
export const PartyChips = memo(function PartyChips() {
  const rows = useChipRows()
  const watched = useGame((store) => store.watchPartyId)
  const zeny = useGame((store) => store.state.account.zeny)
  return (
    <View style={styles.bar}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.strip} contentContainerStyle={styles.row} testID="party-chips">
        {rows.map((row) => (
          <Chip
            key={row.id}
            label={row.name}
            tag={row.tag}
            selected={row.id === watched}
            onPress={() => gameStore.getState().watch(row.id)}
            testID={`switch-${row.id}`}
          />
        ))}
      </ScrollView>
      <Text kind="number" tone="onDark" numberOfLines={1} testID="zeny-purse" style={styles.purse}>
        {priceText(zeny)}
      </Text>
    </View>
  )
})

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingRight: spacing.md },
  strip: { flex: 1, flexGrow: 1, minWidth: 0 },
  row: { gap: spacing.md, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  purse: { flexShrink: 0 }
})
