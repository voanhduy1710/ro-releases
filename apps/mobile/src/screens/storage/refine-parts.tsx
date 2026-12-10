import type { ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'
import { Text } from '../../ui/Text.tsx'
import { colors } from '../../ui/theme.ts'

/** "Chance ........ 60%": one fact of a panel, label left, value right. */
export function FactLine({ label, value, tone }: { label: string; value: string; tone?: 'good' | 'bad' | 'muted' }) {
  return (
    <View style={styles.fact}>
      <Text kind="label" tone="muted" style={{ flexShrink: 0 }}>
        {label}
      </Text>
      <Text kind="label" {...(tone !== undefined && { tone })} style={{ flexShrink: 1, textAlign: 'right' }}>
        {value}
      </Text>
    </View>
  )
}

/** A red-edged box for what cannot be undone (a refine that may destroy, a card that stays for good). */
export function WarningBox({ children, testID }: { children: ReactNode; testID?: string }) {
  return (
    <View style={styles.warning} testID={testID}>
      <Text kind="label" tone="bad" style={{ fontWeight: '700' }}>
        {children}
      </Text>
    </View>
  )
}

/** A result or refusal line under the buttons. */
export function NoteLine({ text, good }: { text: string; good: boolean }) {
  return (
    <Text kind="label" tone={good ? 'good' : 'bad'} style={{ paddingVertical: 2 }}>
      {text}
    </Text>
  )
}

/** The engine's refusal as one sentence. */
export function plain(message: string): string {
  return message.endsWith('.') ? message : `${message}.`
}

const styles = StyleSheet.create({
  fact: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 3, borderBottomWidth: 1, borderBottomColor: colors.line },
  warning: { borderWidth: 2, borderColor: colors.bad, borderRadius: 8, padding: 8, backgroundColor: colors.warningBg }
})
