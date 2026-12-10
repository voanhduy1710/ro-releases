import { StyleSheet, View } from 'react-native'
import { Button } from './Button.tsx'
import { Text } from './Text.tsx'
import { spacing } from './theme.ts'

interface Props {
  text: string
  action?: { label: string; onPress: () => void; testID?: string }
}

/** A calm sentence for a screen with nothing in it, with one optional way forward. */
export function EmptyState({ text, action }: Props) {
  return (
    <View style={styles.box}>
      <Text kind="body" tone="muted" style={{ textAlign: 'center' }}>{text}</Text>
      {action ? <Button label={action.label} onPress={action.onPress} {...(action.testID ? { testID: action.testID } : {})} /> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  box: { alignItems: 'center', justifyContent: 'center', gap: spacing.md, padding: spacing.lg }
})
