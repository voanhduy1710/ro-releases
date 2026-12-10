import { memo, useCallback, useEffect, useState, type ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'
import { useRouter } from 'expo-router'
import { useGame } from '../../store/use-game.ts'
import { Button } from '../../ui/Button.tsx'
import { Sheet } from '../../ui/Sheet.tsx'
import { spacing } from '../../ui/theme.ts'
import { MapScreen } from '../map/MapScreen.tsx'
import { TownButton } from '../travel/TownButton.tsx'

/** The action row's buttons are a little taller than the 44 dp minimum: they are the screen's main controls. */
const ACTION_HEIGHT = 48

/**
 * A route to the Character tab with a new `at` each time, so the same tab and character are applied again even
 * after the player moved away by hand (phase 2 fix 4).
 */
export function characterRoute(sub: string, characterId: string): string {
  return `/character?tab=${sub}&id=${characterId}&at=${Date.now()}`
}

/**
 * The map list in a full-height sheet, for the party it was opened for. The party is fixed when the sheet opens, so
 * watching another party meanwhile does not move an open sheet to it. It closes by itself when that party is gone
 * and after a party is sent somewhere. (Task 3.3 replaces this with a MapSheet.)
 */
export function useMapSheet(): { open: (partyId: string) => void; sheet: ReactNode } {
  const [partyId, setPartyId] = useState<string | null>(null)
  const name = useGame((store) => (partyId === null ? '' : (store.state.parties[partyId]?.name ?? '')))
  const close = useCallback(() => setPartyId(null), [])
  useEffect(() => {
    if (partyId !== null && name === '') close()
  }, [partyId, name, close])
  const sheet = (
    <Sheet visible={partyId !== null && name !== ''} height="full" title={`Where should ${name} go?`} onRequestClose={close} testID="map-sheet">
      {partyId === null || name === '' ? null : <MapScreen partyId={partyId} onSent={close} />}
    </Sheet>
  )
  return { open: setPartyId, sheet }
}

/**
 * Phase 2 Task 2.5: the Fight home's bottom row, Map · Town · Rules · Bosses, fixed above the tab bar. When Town is
 * off, a tap on it says why in a toast. Memoised on `partyId`: the fight's ticks do not draw it (or its open sheet)
 * again.
 */
export const ActionRow = memo(function ActionRow({ partyId }: { partyId: string }) {
  const router = useRouter()
  const map = useMapSheet()
  const leader = useGame((store) => store.state.parties[partyId]?.members[0] ?? '')
  return (
    <View style={styles.box}>
      <View style={styles.row} testID="action-row">
        <View style={styles.cell}>
          <Button label="Map" minWidth={44} style={styles.button} onPress={() => map.open(partyId)} testID="action-map" />
        </View>
        <View style={styles.cell}>
          <TownButton partyId={partyId} label="Town" showReason={false} reasonOnTap style={styles.button} testID="action-town" />
        </View>
        <View style={styles.cell}>
          <Button
            label="Rules"
            minWidth={44}
            style={styles.button}
            disabled={leader === ''}
            onPress={() => router.push(characterRoute('rules', leader))}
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
})

const styles = StyleSheet.create({
  box: { paddingHorizontal: spacing.md, paddingBottom: spacing.md, paddingTop: spacing.sm },
  row: { flexDirection: 'row', flexWrap: 'nowrap', gap: spacing.md },
  cell: { flex: 1, minWidth: 0 },
  button: { minHeight: ACTION_HEIGHT }
})
