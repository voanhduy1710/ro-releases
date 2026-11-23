import { StyleSheet, TextInput } from 'react-native'
import { colors, minTouch } from '../../ui/theme.ts'

interface Props {
  value: string
  onChangeText: (text: string) => void
  invalid: boolean
}

/** The "how many" box of the item popup: digits only on the phone keyboard, at least 44 px high. */
export function AmountField({ value, onChangeText, invalid }: Props) {
  return (
    <TextInput
      accessibilityLabel="Amount"
      testID="item-amount"
      value={value}
      onChangeText={onChangeText}
      keyboardType="number-pad"
      inputMode="numeric"
      selectTextOnFocus
      style={[styles.field, invalid && { borderColor: colors.bad }]}
    />
  )
}

const styles = StyleSheet.create({
  field: {
    minHeight: minTouch,
    width: 96,
    paddingHorizontal: 10,
    borderWidth: 2,
    borderColor: colors.accent,
    borderRadius: 4,
    backgroundColor: colors.panel,
    color: colors.ink,
    fontSize: 16,
    textAlign: 'right'
  }
})
