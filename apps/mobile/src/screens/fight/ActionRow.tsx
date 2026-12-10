import { memo } from 'react'
import { StyleSheet, View } from 'react-native'
import { useRouter } from 'expo-router'
import { useGame } from '../../store/use-game.ts'
import { Button } from '../../ui/Button.tsx'
import { spacing } from '../../ui/theme.ts'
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
 * Phase 2 Task 2.5: the Fight home's bottom row, Map · Town · Rules · Bosses, fixed above the tab bar. When Town is
 * off, a tap on it says why in a toast. Map asks the Fight home to open its one map sheet for this party (Task 3.3).
 * Memoised on `partyId` and the stable `onOpenMap`: the fight's ticks do not draw it again.
 */
export const ActionRow = memo(function ActionRow({ partyId, onOpenMap }: { partyId: string; onOpenMap: (partyId: string) => void }) {
  const router = useRouter()
  const leader = useGame((store) => store.state.parties[partyId]?.members[0] ?? '')
  return (
    <View style={styles.box}>
      <View style={styles.row} testID="action-row">
        <View style={styles.cell}>
          <Button label="Map" minWidth={44} style={styles.button} onPress={() => onOpenMap(partyId)} testID="action-map" />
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
    </View>
  )
})

const styles = StyleSheet.create({
  box: { paddingHorizontal: spacing.md, paddingBottom: spacing.md, paddingTop: spacing.sm },
  row: { flexDirection: 'row', flexWrap: 'nowrap', gap: spacing.md },
  cell: { flex: 1, minWidth: 0 },
  button: { minHeight: ACTION_HEIGHT }
})
