import type { ComponentRef, ReactNode } from 'react'
import { useEffect, useRef } from 'react'
import { Pressable, View, type StyleProp, type ViewStyle } from 'react-native'
import { Text } from './Text.tsx'
import { colors, minTouch, type Look } from './theme.ts'

interface Props {
  danger?: boolean
  autoFocus?: boolean
  label: string
  onPress?: () => void
  disabled?: boolean
  selected?: boolean
  variant?: Look
  icon?: ReactNode
  minWidth?: number
  style?: StyleProp<ViewStyle>
  testID?: string
  accessibilityLabel?: string
  accessibilityHint?: string
}

/** Drawn RO bevel, independent of client art, inside a 44 dp touch target. */
export function Button({ label, onPress, disabled = false, selected = false, danger = false, autoFocus = false, icon, minWidth = 72, style, testID, accessibilityLabel, accessibilityHint }: Props) {
  const ref = useRef<ComponentRef<typeof View>>(null)
  useEffect(() => { if (autoFocus) ref.current?.focus() }, [autoFocus])
  return (
    <Pressable ref={ref} testID={testID} accessibilityLabel={accessibilityLabel} accessibilityHint={accessibilityHint} accessibilityRole="button" accessibilityState={{ disabled, selected }} aria-pressed={selected} disabled={disabled} onPress={onPress}
      style={[{ minHeight: minTouch, minWidth: Math.max(minWidth, minTouch), justifyContent: 'center', flexShrink: 1 }, style]}>
      {({ pressed }) => {
        const down = !disabled && (pressed || selected)
        return (
          <View style={{ minHeight: 32, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 3, borderWidth: 1,
            borderColor: down ? colors.button.borderDown : colors.button.border, borderTopColor: down ? colors.button.borderDown : colors.button.highlight,
            borderBottomWidth: 2, backgroundColor: disabled ? colors.button.disabled : danger ? colors.button.danger : down ? colors.button.baseDown : colors.button.base,
            overflow: 'hidden', flexDirection: 'row', gap: 5, alignItems: 'center', justifyContent: 'center' }}>
            <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: '45%', backgroundColor: danger && !disabled ? colors.button.glossDanger : down ? colors.button.glossDown : colors.button.gloss }} />
            {icon}
            <Text kind="label" style={{ position: 'relative', color: disabled ? colors.buttonDisabledText : danger ? colors.bad : colors.ink }} numberOfLines={1}>{label}</Text>
          </View>
        )
      }}
    </Pressable>
  )
}
