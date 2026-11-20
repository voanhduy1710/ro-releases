import type { ReactNode } from 'react'
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'
import { useBoxSize } from './art.tsx'
import { ThreeSliceArt, trio } from './FrameArt.tsx'
import { useLook } from './look.tsx'
import { Text } from './Text.tsx'
import { colors, minTouch, type Look } from './theme.ts'

/** The client's button picture is 20 px high; it is drawn at 2× (40 px) inside a 44 px touch area. */
const artHeight = 40

interface Props {
  label: string
  onPress?: () => void
  disabled?: boolean
  /** Shown as pressed while on (a chosen filter, the current page). */
  selected?: boolean
  variant?: Look
  /** Something drawn before the label, such as an icon. */
  icon?: ReactNode
  minWidth?: number
  style?: StyleProp<ViewStyle>
  testID?: string
}

/** A push button: three art pieces (left cap, stretching middle, right cap) with real text in look A, a flat rounded
 *  button in look B. At least 44 px high and 44 px wide to touch. */
export function Button({ label, onPress, disabled = false, selected = false, variant, icon, minWidth = 72, style, testID }: Props) {
  const look = useLook(variant)
  const { size, onLayout } = useBoxSize()
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled, selected }}
      disabled={disabled}
      onPress={onPress}
      style={[{ minHeight: minTouch, minWidth: Math.max(minWidth, minTouch), justifyContent: 'center' }, style]}
    >
      {({ pressed }) => {
        const down = !disabled && (pressed || selected)
        const color = disabled ? colors.buttonDisabledText : colors.ink
        return (
          <View
            onLayout={onLayout}
            style={[
              look === 'a' ? styles.art : styles.flat,
              look === 'b' && { backgroundColor: disabled ? colors.buttonDisabled : down ? colors.buttonFlatPressed : colors.buttonFlat },
              look === 'b' && disabled && { borderColor: '#c4c4c4' }
            ]}
          >
            {look === 'a' && size ? (
              <ThreeSliceArt
                pieces={trio(`btn_${disabled ? 'disable' : down ? 'press' : 'out'}_`)}
                width={size.width}
                height={artHeight}
                scale={2}
              />
            ) : null}
            {icon}
            <Text kind="label" style={{ color }} numberOfLines={1}>
              {label}
            </Text>
          </View>
        )
      }}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  art: { height: artHeight, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  flat: {
    height: minTouch,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: colors.buttonFlatBorder,
    borderRadius: 8
  }
})
