import { useRef, useState } from 'react'
import { View, type GestureResponderEvent } from 'react-native'
import { colors, minTouch } from './theme.ts'

/**
 * A plain 0 to 1 slider drawn with views, so it works the same on the phone, the web and the exe (React Native
 * has none built in). Drag or tap anywhere on the bar; screen readers get increment / decrement in steps of 10%.
 */
export function Slider({ value, onChange, label, disabled = false }: { value: number; onChange: (value: number) => void; label: string; disabled?: boolean }) {
  const [width, setWidth] = useState(0)
  const origin = useRef(0)
  const clamp = (v: number) => Math.min(1, Math.max(0, Math.round(v * 100) / 100))
  const at = (event: GestureResponderEvent) => {
    if (width > 0) onChange(clamp((event.nativeEvent.pageX - origin.current) / width))
  }
  const percent = Math.round(clamp(value) * 100)
  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      accessibilityValue={{ min: 0, max: 100, now: percent, text: `${percent}%` }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(event) => onChange(clamp(value + (event.nativeEvent.actionName === 'increment' ? 0.1 : -0.1)))}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      onStartShouldSetResponder={() => !disabled}
      onMoveShouldSetResponder={() => !disabled}
      onResponderTerminationRequest={() => false}
      onResponderGrant={(event) => {
        origin.current = event.nativeEvent.pageX - event.nativeEvent.locationX
        at(event)
      }}
      onResponderMove={at}
      style={{ height: minTouch, justifyContent: 'center', opacity: disabled ? 0.5 : 1 }}
    >
      <View pointerEvents="none" style={{ height: 6, borderRadius: 3, backgroundColor: colors.line, overflow: 'hidden' }}>
        <View style={{ width: `${percent}%`, height: '100%', backgroundColor: colors.accent }} />
      </View>
      <View
        pointerEvents="none"
        style={{ position: 'absolute', left: `${percent}%`, marginLeft: -9, width: 18, height: 18, borderRadius: 9, backgroundColor: colors.panel, borderWidth: 2, borderColor: colors.accent }}
      />
    </View>
  )
}
