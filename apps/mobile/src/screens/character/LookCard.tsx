import type { Character } from '@ro-idle/game-core'
import { StyleSheet, View } from 'react-native'
import { assetIndex } from '../../data/asset-index.ts'
import { Button } from '../../ui/Button.tsx'
import { Text } from '../../ui/Text.tsx'
import { Window } from '../../ui/Window.tsx'
import { lookChoices, lookCommand } from './look-view.ts'
import { useNotice } from './notice.tsx'
import { Stepper } from './Stepper.tsx'

/** One row of dye buttons: 0 is the sheet's own colours. */
function DyeRow({ label, colors, value, onPick, testID }: { label: string; colors: number[]; value: number; onPick: (color: number) => void; testID: string }) {
  return (
    <View style={styles.row}>
      <Text kind="small" tone="muted" style={styles.label}>
        {label}
      </Text>
      <View style={styles.choices}>
        {colors.map((color) => (
          <Button key={color} label={color === 0 ? 'Own' : String(color)} selected={color === value} minWidth={40} onPress={() => onPick(color)} testID={`${testID}-${color}`} />
        ))}
      </View>
    </View>
  )
}

/**
 * Look (stage 6 Task 8): hair style, hair dye and clothes dye, free to change at any time. Only the dyes the client
 * art has are offered; the card above shows the result.
 */
export function LookCard({ character }: { character: Character }) {
  const { send } = useNotice()
  const look = lookChoices(character, assetIndex)
  const change = (part: { hairStyle?: number; hairColor?: number; clothesColor?: number }): void => {
    send(lookCommand(character, assetIndex, part))
  }
  return (
    <Window title="Look">
      <View style={styles.row}>
        <Text kind="small" tone="muted" style={styles.label}>
          Hair style
        </Text>
        <Stepper value={look.hairStyle} step={1} min={look.firstStyle} max={look.lastStyle} onChange={(hairStyle) => change({ hairStyle })} testID="look-hair-style" />
      </View>
      <DyeRow label="Hair dye" colors={look.hairColors} value={look.hairColor} onPick={(hairColor) => change({ hairColor })} testID="look-hair-color" />
      <DyeRow label="Clothes dye" colors={look.clothesColors} value={look.clothesColor} onPick={(clothesColor) => change({ clothesColor })} testID="look-clothes-color" />
    </Window>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, marginVertical: 3 },
  label: { width: 76 },
  choices: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 4 }
})
