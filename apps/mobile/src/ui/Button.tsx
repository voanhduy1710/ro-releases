import type { ComponentRef, ReactNode } from 'react'
import { useEffect, useRef } from 'react'
import { Pressable, type StyleProp, type View, type ViewStyle } from 'react-native'
import { Text } from './Text.tsx'
import { colors, minTouch, radius, spacing, type Look } from './theme.ts'

interface Props {
  danger?: boolean
  autoFocus?: boolean
  label: string
  onPress?: () => void
  disabled?: boolean
  selected?: boolean
  /** Still accepted from older callers; both looks draw the same flat button now. */
  variant?: Look
  icon?: ReactNode
  minWidth?: number
  style?: StyleProp<ViewStyle>
  testID?: string
  accessibilityLabel?: string
  accessibilityHint?: string
}

/** The one flat button of the app: theme tokens only, card radius, at least 44 dp high. */
export function Button({ label, onPress, disabled = false, selected = false, danger = false, autoFocus = false, icon, minWidth = 72, style, testID, accessibilityLabel, accessibilityHint }: Props) {
  const ref = useRef<ComponentRef<typeof View>>(null)
  useEffect(() => { if (autoFocus) ref.current?.focus() }, [autoFocus])
  const textColor = disabled ? colors.buttonDisabledText : selected ? colors.white : danger ? colors.bad : colors.ink
  return (
    <Pressable ref={ref} testID={testID} accessibilityLabel={accessibilityLabel} accessibilityHint={accessibilityHint} accessibilityRole="button" accessibilityState={{ disabled, selected }} aria-pressed={selected} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [
        {
          minHeight: minTouch, minWidth: Math.max(minWidth, minTouch), flexShrink: 1,
          flexDirection: 'row', gap: spacing.sm, alignItems: 'center', justifyContent: 'center',
          paddingHorizontal: spacing.lg, borderRadius: radius.card, borderWidth: 1,
          borderColor: disabled ? colors.buttonDisabled : selected ? colors.chipSelected : danger ? colors.bad : colors.buttonFlatBorder,
          backgroundColor: disabled ? colors.buttonDisabled : selected ? colors.chipSelected : pressed ? colors.buttonFlatPressed : danger ? colors.badBg : colors.buttonFlat
        },
        style
      ]}>
      {icon}
      <Text kind="label" style={{ color: textColor }} numberOfLines={1}>{label}</Text>
    </Pressable>
  )
}
