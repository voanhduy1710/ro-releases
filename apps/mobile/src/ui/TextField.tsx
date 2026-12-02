import { StyleSheet, TextInput } from 'react-native'
import { colors, minTouch } from './theme.ts'

interface Props {
  compact?: boolean
  value: string
  onChangeText: (text: string) => void
  placeholder?: string
  /** Draws the border in red: the text is not acceptable. */
  invalid?: boolean
  onSubmitEditing?: () => void
  accessibilityLabel?: string
  testID?: string
  /** `password`: hides what is typed; `email`: an email keyboard. Both: no capitals, no autocorrect. */
  kind?: 'text' | 'email' | 'password'
}

/** A one-line box to type in: white, with the kit's border, at least 44 px high. It never limits the length itself. */
export function TextField({ compact = false, value, onChangeText, placeholder, invalid = false, onSubmitEditing, accessibilityLabel, testID, kind = 'text' }: Props) {
  return (
    <TextInput
      testID={testID}
      accessibilityLabel={accessibilityLabel}
      style={[styles.field, compact && { minHeight: 32, height: 32, paddingHorizontal: 6, borderWidth: 1, fontSize: 13 }, invalid && { borderColor: colors.bad }]}
      value={value}
      onChangeText={onChangeText}
      {...(placeholder !== undefined && { placeholder })}
      {...(onSubmitEditing !== undefined && { onSubmitEditing })}
      placeholderTextColor={colors.muted}
      autoCorrect={false}
      spellCheck={false}
      {...(kind !== 'text' && { autoCapitalize: 'none' as const })}
      {...(kind === 'email' && { keyboardType: 'email-address' as const, autoComplete: 'email' as const })}
      {...(kind === 'password' && { secureTextEntry: true, autoComplete: 'current-password' as const })}
      returnKeyType="done"
    />
  )
}

const styles = StyleSheet.create({
  field: {
    minHeight: minTouch,
    paddingHorizontal: 10,
    borderWidth: 2,
    borderColor: colors.accent,
    borderRadius: 4,
    backgroundColor: colors.panel,
    color: colors.ink,
    fontSize: 16
  }
})
