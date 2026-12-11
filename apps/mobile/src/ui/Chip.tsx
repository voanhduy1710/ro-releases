import type { ReactNode } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { Badge } from './Badge.tsx'
import { Text } from './Text.tsx'
import { colors, minTouch, radius, spacing } from './theme.ts'

export type TagTone = 'bad' | 'warn' | 'good' | 'info'

interface Props {
  label: string
  selected?: boolean
  tag?: { text: string; tone: TagTone }
  badge?: number
  icon?: ReactNode
  onPress?: () => void
  disabled?: boolean
  testID?: string
}

/** The widest a label gets; a longer one (a 24-letter party name) ends in an ellipsis. */
const LABEL_MAX_WIDTH = 160

const tagBg = { bad: colors.badBg, warn: colors.warnBg, good: colors.goodBg, info: colors.infoBg } as const
const tagText = { bad: colors.bad, warn: colors.warn, good: colors.good, info: colors.link } as const

/** The small coloured tag of a chip; a list row can show the same one on its own. */
export function ChipTag({ text, tone }: { text: string; tone: TagTone }) {
  return (
    <View style={[styles.tag, { backgroundColor: tagBg[tone] }]}>
      <Text kind="small" style={{ color: tagText[tone] }} numberOfLines={1}>{text}</Text>
    </View>
  )
}

/** One flat pill for filters, pickers and choices. */
export function Chip({ label, selected = false, tag, badge, icon, onPress, disabled = false, testID }: Props) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
      aria-pressed={selected}
      disabled={disabled}
      onPress={onPress}
      style={[styles.chip, selected && styles.selected, disabled && styles.disabled]}
    >
      {icon}
      <Text kind="label" style={[styles.label, disabled ? styles.disabledText : selected ? styles.selectedText : null]} numberOfLines={1}>{label}</Text>
      {tag ? <ChipTag text={tag.text} tone={tag.tone} /> : null}
      {badge !== undefined ? <Badge count={badge} /> : null}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  chip: {
    minHeight: minTouch,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.chip,
    borderWidth: 1,
    borderColor: colors.chipBorder,
    backgroundColor: colors.chip
  },
  label: { maxWidth: LABEL_MAX_WIDTH, flexShrink: 1 },
  selected: { backgroundColor: colors.chipSelected, borderColor: colors.chipSelected },
  selectedText: { color: colors.white },
  disabled: { backgroundColor: colors.buttonDisabled, borderColor: colors.buttonDisabled },
  disabledText: { color: colors.buttonDisabledText },
  tag: { paddingHorizontal: spacing.sm, borderRadius: radius.chip }
})
