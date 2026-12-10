import { useState, type ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'
import { useRouter } from 'expo-router'
import { useGame } from '../../store/use-game.ts'
import { Button } from '../../ui/Button.tsx'
import { Sheet } from '../../ui/Sheet.tsx'
import { Text } from '../../ui/Text.tsx'
import { spacing } from '../../ui/theme.ts'
import { MapScreen } from '../map/MapScreen.tsx'
import { TownButton } from '../travel/TownButton.tsx'
import { townAction } from '../travel/town-view.ts'

/** The action row's buttons are a little taller than the 44 dp minimum: they are the screen's main controls. */
const ACTION_HEIGHT = 48

/**
 * The map list in a full-height sheet, for the party it was opened for. The party is fixed when the sheet opens, so
 * watching another party meanwhile does not move an open sheet to it. (Task 3.3 replaces this with a MapSheet.)
 */
export function useMapSheet(): { open: (partyId: string) => void; sheet: ReactNode } {
  const [partyId, setPartyId] = useState<string | null>(null)
  const name = useGame((store) => (partyId === null ? '' : (store.state.parties[partyId]?.name ?? '')))
  const sheet = (
    <Sheet visible={partyId !== null} height="full" title={`Where should ${name} go?`} onRequestClose={() => setPartyId(null)} testID="map-sheet">
      {partyId === null ? null : <MapScreen partyId={partyId} />}
    </Sheet>
  )
  return { open: setPartyId, sheet }
}

/**
 * Phase 2 Task 2.5: the Fight home's bottom row, Map · Town · Rules · Bosses, fixed above the tab bar. When Town is
 * off, why is said on one muted line above the row.
 */
export function ActionRow({ partyId }: { partyId: string }) {
  const router = useRouter()
  const map = useMapSheet()
  const leader = useGame((store) => store.state.parties[partyId]?.members[0] ?? '')
  const townReason = useGame((store) => {
    const action = townAction(store.state, store.data, partyId)
    return action.kind === 'none' ? action.reason : ''
  })
  return (
    <View style={styles.box}>
      {townReason === '' ? null : (
        <Text kind="small" tone="onDark" numberOfLines={1} testID="town-reason" style={styles.reason}>
          {townReason}
        </Text>
      )}
      <View style={styles.row} testID="action-row">
        <View style={styles.cell}>
          <Button label="Map" minWidth={44} style={styles.button} onPress={() => map.open(partyId)} testID="action-map" />
        </View>
        <View style={styles.cell}>
          <TownButton partyId={partyId} label="Town" showReason={false} style={styles.button} testID="action-town" />
        </View>
        <View style={styles.cell}>
          <Button
            label="Rules"
            minWidth={44}
            style={styles.button}
            disabled={leader === ''}
            onPress={() => router.push(`/character?tab=rules&id=${leader}`)}
            testID="action-rules"
          />
        </View>
        <View style={styles.cell}>
          <Button label="Bosses" minWidth={44} style={styles.button} onPress={() => router.push('/bosses')} testID="action-bosses" />
        </View>
      </View>
      {map.sheet}
    </View>
  )
}

const styles = StyleSheet.create({
  box: { paddingHorizontal: spacing.md, paddingBottom: spacing.md, paddingTop: spacing.sm },
  reason: { paddingBottom: spacing.sm },
  row: { flexDirection: 'row', flexWrap: 'nowrap', gap: spacing.md },
  cell: { flex: 1, minWidth: 0 },
  button: { minHeight: ACTION_HEIGHT }
})
