import { StyleSheet, TextInput } from 'react-native'
import { colors } from '../ui/theme.ts'

interface Props {
  value: string
  /** Left out for a box that only shows text (it can still be selected and copied). */
  onChangeText?: (text: string) => void
  placeholder?: string
  testID?: string
}

/** The box a save text is shown or pasted in: small type, several lines, no spell-checking of the gibberish. */
export function SaveTextBox({ value, onChangeText, placeholder, testID }: Props) {
  return (
    <TextInput
      testID={testID}
      style={styles.box}
      value={value}
      {...(onChangeText ? { onChangeText } : { readOnly: true })}
      {...(placeholder !== undefined && { placeholder })}
      placeholderTextColor={colors.muted}
      multiline
      selectTextOnFocus={onChangeText === undefined}
      autoCapitalize="none"
      autoCorrect={false}
      spellCheck={false}
    />
  )
}

const styles = StyleSheet.create({
  box: {
    height: 140,
    padding: 8,
    borderWidth: 1,
    borderColor: colors.panelBorder,
    borderRadius: 6,
    backgroundColor: colors.panel,
    color: colors.ink,
    fontSize: 12,
    lineHeight: 16,
    textAlignVertical: 'top'
  }
})
