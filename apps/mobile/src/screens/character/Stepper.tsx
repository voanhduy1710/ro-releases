import { useEffect, useState } from 'react'
import { StyleSheet, TextInput, View } from 'react-native'
import { Button } from '../../ui/Button.tsx'
import { colors, minTouch } from '../../ui/theme.ts'

interface Props {
  value: number
  /** What the − and + buttons add or take. */
  step: number
  min?: number
  max: number
  onChange: (value: number) => void
  testID?: string
}

/** A number with − and + beside it; the number can also be typed. A change is sent when a button is pressed or the typing ends. */
export function Stepper({ value, step, min = 0, max, onChange, testID }: Props) {
  const [text, setText] = useState(String(value))
  useEffect(() => setText(String(value)), [value])
  const commit = (next: number): void => onChange(Math.min(max, Math.max(min, Number.isFinite(next) ? Math.trunc(next) : value)))
  return (
    <View style={styles.row}>
      <Button label="−" variant="b" minWidth={minTouch} disabled={value <= min} onPress={() => commit(value - step)} {...(testID !== undefined && { testID: `${testID}-minus` })} />
      <TextInput
        value={text}
        onChangeText={setText}
        onEndEditing={() => commit(Number(text))}
        onSubmitEditing={() => commit(Number(text))}
        keyboardType="number-pad"
        selectTextOnFocus
        accessibilityLabel="Amount"
        testID={testID}
        style={styles.input}
      />
      <Button label="+" variant="b" minWidth={minTouch} disabled={value >= max} onPress={() => commit(value + step)} {...(testID !== undefined && { testID: `${testID}-plus` })} />
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  input: {
    width: 64,
    height: minTouch,
    textAlign: 'center',
    fontSize: 14,
    fontWeight: '700',
    color: colors.ink,
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.buttonFlatBorder,
    borderRadius: 8
  }
})
