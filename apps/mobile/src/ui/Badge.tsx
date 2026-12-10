import { StyleSheet, View } from 'react-native'
import { Text } from './Text.tsx'
import { colors, radius, spacing } from './theme.ts'

interface Props {
  count?: number | null | undefined
  label?: string
  tone?: 'bad' | 'warn' | 'info' | undefined
}

const toneBg = { bad: colors.bad, warn: colors.warn, info: colors.link } as const

/** Small flat count pill. Nothing for 0 or below; 99+ above 99. */
export function Badge({ count, label, tone = 'bad' }: Props) {
  let text = label
  if (count != null) {
    if (count <= 0) return null
    text = count > 99 ? '99+' : String(count)
  }
  if (!text) return null
  return (
    <View style={[styles.pill, { backgroundColor: toneBg[tone] }]}>
      <Text kind="small" style={styles.text} numberOfLines={1}>{text}</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  pill: {
    minWidth: 20,
    minHeight: 20,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.chip,
    alignItems: 'center',
    justifyContent: 'center'
  },
  text: { color: colors.white }
})
