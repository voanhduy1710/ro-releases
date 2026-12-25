import type { ReactNode } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { Text } from './Text.tsx'
import { colors, minTouch } from './theme.ts'

interface Props {
  title: string
  subtitle?: string
  /** Something to know before choosing the row, in full under the subtitle (it wraps; the subtitle does not). */
  note?: string
  /** Why the row cannot be used (shown in red under the subtitle). */
  reason?: string
  /** Usually an `ItemIcon` or `SkillIcon`. */
  left?: ReactNode
  /** A number, a price or a `Button`. */
  right?: ReactNode
  /** `right` is a control of its own (a `Button`): it sits beside the pressable row, not inside it (review L11). */
  rightIsAction?: boolean
  onPress?: () => void
  /** Greyed out. */
  disabled?: boolean
  /** The last row of a list has no line under it. */
  last?: boolean
  /** The row is the chosen one of a pick list (shown with a tinted background, read out as selected). */
  selected?: boolean
  testID?: string
}

/**
 * One row of a list: icon, two lines of text and something on the right, at least 56 px high. When the row can be
 * pressed and its right part is a control (`rightIsAction`), that part sits beside the pressable part, not inside it,
 * so a button is never inside a button (review L11); a plain marker on the right stays part of the tap area.
 */
export function ListRow({ title, subtitle, note, reason, left, right, rightIsAction = false, onPress, disabled = false, last = false, selected, testID }: Props) {
  const split = onPress !== undefined && rightIsAction && right !== undefined
  const rowStyle = [styles.row, !last && styles.line, selected === true && styles.selected, disabled && { opacity: 0.55 }]
  const body = (
    <>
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
        {note ? (
          <Text kind="small" tone="muted">
            {note}
          </Text>
        ) : null}
        {reason ? (
          <Text kind="small" tone="bad">
            {reason}
          </Text>
        ) : null}
      </View>
    </>
  )
  const pressable = (style: object | object[]) => (
    <Pressable accessibilityRole={onPress ? 'button' : undefined} aria-selected={selected} testID={testID} disabled={!onPress || disabled} onPress={onPress} style={style}>
      {body}
      {split ? null : right}
    </Pressable>
  )
  if (!split) return pressable(rowStyle)
  return (
    <View style={rowStyle}>
      {pressable(styles.press)}
      {right}
    </View>
  )
}

const styles = StyleSheet.create({
  row: { minHeight: Math.max(56, minTouch), flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4, paddingHorizontal: 2 },
  line: { borderBottomWidth: 1, borderBottomColor: colors.line },
  text: { flex: 1, minWidth: 0 },
  press: { flex: 1, minWidth: 0, alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', gap: 10 },
  selected: { backgroundColor: colors.buttonFlat }
})
