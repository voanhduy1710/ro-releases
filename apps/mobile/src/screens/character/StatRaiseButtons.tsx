import { Pressable, StyleSheet, View } from 'react-native'
import type { Stat } from '@ro-idle/game-data'
import type { Character } from '@ro-idle/game-core'
import { Text } from '../../ui/Text.tsx'
import { colors, minTouch, spacing } from '../../ui/theme.ts'
import { statRows } from './stat-rows.ts'

interface Props {
  character: Character
  /** The "Per press" setting: shown in the label as "STR +10" when it is 10. */
  perPress: 1 | 10
  onRaise: (stat: Stat) => void
}

/** The six raise buttons as a 3 by 2 grid, each at least 44 dp, with what the next raise costs. */
export function StatRaiseButtons({ character, perPress, onRaise }: Props) {
  // Only `stats` is read for the rows' raise rules; the bonus part is not shown here.
  const rows = statRows(character, { stats: character.stats })
  return (
    <View style={styles.grid}>
      {rows.map((row) => (
        <Pressable
          key={row.stat}
          accessibilityRole="button"
          accessibilityLabel={`Raise ${row.label}${row.cost === null ? '' : `, costs ${row.cost}`}`}
          accessibilityHint={row.canRaise ? undefined : (row.reason ?? 'Not enough stat points')}
          accessibilityState={{ disabled: !row.canRaise }}
          disabled={!row.canRaise}
          onPress={() => onRaise(row.stat)}
          style={[styles.cell, { minHeight: minTouch, minWidth: minTouch }, !row.canRaise && styles.cellOff]}
          testID={`raise-${row.stat}`}
        >
          <Text kind="label" style={row.canRaise ? undefined : styles.offText}>{`${row.label} +${perPress === 10 ? '10' : ''}`}</Text>
          <Text kind="small" tone="muted">{row.cost === null ? 'maximum' : `costs ${row.cost}`}</Text>
        </Pressable>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, paddingHorizontal: spacing.sm, marginTop: spacing.md },
  cell: {
    // Three to a row: a third of the width less the two 8 dp gaps shared out.
    flexBasis: '30%', flexGrow: 1, alignItems: 'center', justifyContent: 'center',
    borderRadius: 4, borderWidth: 1, borderColor: colors.buttonFlatBorder, backgroundColor: colors.buttonFlat, paddingVertical: spacing.sm
  },
  cellOff: { backgroundColor: colors.buttonDisabled, borderColor: colors.line },
  offText: { color: colors.buttonDisabledText }
})
