import { useRef } from 'react'
import { PanResponder, StyleSheet, View } from 'react-native'
import { Text } from '../../ui/Text.tsx'
import { colors } from '../../ui/theme.ts'

interface Props {
  index: number
  /** The finger moved this far (pixels) since it went down. */
  onMove: (dy: number) => void
  /** The finger came up this far from where it went down. */
  onDrop: (dy: number) => void
  /** One place up or down, for screen readers (the "increment" and "decrement" actions). */
  onStep: (step: -1 | 1) => void
}

/** The ⠿ grip of a rule row. The responder is made once; the latest callbacks are read through a ref. */
export function RuleDragHandle({ index, onMove, onDrop, onStep }: Props) {
  const latest = useRef({ onMove, onDrop })
  latest.current = { onMove, onDrop }
  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_, gesture) => latest.current.onMove(gesture.dy),
      onPanResponderRelease: (_, gesture) => latest.current.onDrop(gesture.dy),
      onPanResponderTerminate: () => latest.current.onDrop(0)
    })
  ).current
  return (
    <View
      {...responder.panHandlers}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={`Move rule ${index + 1}`}
      accessibilityActions={[{ name: 'increment', label: 'Move up' }, { name: 'decrement', label: 'Move down' }]}
      onAccessibilityAction={(event) => onStep(event.nativeEvent.actionName === 'increment' ? -1 : 1)}
      style={styles.handle}
      testID={`rule-handle-${index + 1}`}
    >
      <Text kind="heading" tone="muted" style={styles.grip}>
        ⠿
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  handle: { width: 32, minHeight: 44, justifyContent: 'center', alignItems: 'center', cursor: 'grab' as never },
  grip: { color: colors.muted, fontSize: 20 }
})
