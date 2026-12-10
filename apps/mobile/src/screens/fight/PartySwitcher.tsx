import { ScrollView, StyleSheet, View } from 'react-native'
import { gameStore, useGame } from '../../store/use-game.ts'
import { Button } from '../../ui/Button.tsx'
import { colors } from '../../ui/theme.ts'
import { partyIds } from '../party/party-rows.ts'

/** Each party as `id|name|held`, one string, so the switcher draws again only when a party, a name or a hold changes. */
function usePartyChips(): { id: string; name: string; held: boolean }[] {
  const joined = useGame((store) =>
    partyIds(store.state)
      .sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)) || a.localeCompare(b))
      .map((id) => {
        const party = store.state.parties[id]
        return `${id}\u0001${party?.name ?? id}\u0001${party?.activity.kind === 'held' ? 1 : 0}`
      })
      .join('\u0002')
  )
  if (joined === '') return []
  return joined.split('\u0002').map((chip) => {
    const [id = '', name = '', held = '0'] = chip.split('\u0001')
    return { id, name, held: held === '1' }
  })
}

/**
 * Stage 4 Task 9: the parties across the top of the Fight screen, the watched one pressed, a held one marked red.
 * A tap only changes which party is watched: it sends no command.
 */
export function PartySwitcher() {
  const chips = usePartyChips()
  const watched = useGame((store) => store.watchPartyId)
  if (chips.length < 2) return null
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row} style={styles.strip}>
      {chips.map((chip) => (
        <Button
          key={chip.id}
          label={chip.name}
          selected={chip.id === watched}
          onPress={() => gameStore.getState().watch(chip.id)}
          minWidth={64}
          testID={`switch-${chip.id}`}
          {...(chip.held && { icon: <View style={styles.held} accessibilityLabel="held" testID={`held-${chip.id}`} /> })}
        />
      ))}
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  strip: { flexGrow: 0 },
  row: { gap: 4, paddingHorizontal: 4, paddingVertical: 2 },
  held: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.bad, borderWidth: 1, borderColor: colors.heldBorder }
})
