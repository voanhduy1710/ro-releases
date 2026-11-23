import type { ReactNode } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { Text } from './Text.tsx'
import { colors, minTouch } from './theme.ts'

interface Props {
  title: string
  subtitle?: string
  /** Why the row cannot be used (shown in red under the subtitle). */
  reason?: string
  /** Usually an `ItemIcon` or `SkillIcon`. */
  left?: ReactNode
  /** A number, a price or a `Button`. */
  right?: ReactNode
  onPress?: () => void
  /** Greyed out. */
  disabled?: boolean
  /** The last row of a list has no line under it. */
  last?: boolean
  /** The row is the chosen one of a pick list (shown with a tinted background, read out as selected). */
  selected?: boolean
  testID?: string
}

/** One row of a list: icon, two lines of text and something on the right, at least 56 px high. */
export function ListRow({ title, subtitle, reason, left, right, onPress, disabled = false, last = false, selected, testID }: Props) {
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      aria-selected={selected}
      testID={testID}
      disabled={!onPress || disabled}
      onPress={onPress}
      style={[styles.row, !last && styles.line, selected === true && styles.selected, disabled && { opacity: 0.55 }]}
    >
      {left}
      <View style={styles.text}>
        <Text kind="heading" numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text kind="small" tone="muted" numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
        {reason ? (
          <Text kind="small" tone="bad">
            {reason}
          </Text>
        ) : null}
      </View>
      {right}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  row: { minHeight: Math.max(56, minTouch), flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4, paddingHorizontal: 2 },
  line: { borderBottomWidth: 1, borderBottomColor: colors.line },
  text: { flex: 1, minWidth: 0 },
  selected: { backgroundColor: colors.buttonFlat }
})
