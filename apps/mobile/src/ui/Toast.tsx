import { useEffect, useRef } from 'react'
import { Animated, Pressable, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Text } from './Text.tsx'
import { useVisualPreferences } from './preferences.ts'
import { hideToast, useToast } from './toast-store.ts'
import { colors, minTouch, motion, radius, spacing } from './theme.ts'

const TAB_BAR_HEIGHT = 64
const accent = { info: colors.link, good: colors.good, bad: colors.bad } as const

/** The short message above the tab bar: newest replaces older, tap hides, never blocks taps elsewhere. */
export function ToastHost() {
  const toast = useToast()
  const insets = useSafeAreaInsets()
  const { reduceAnimations } = useVisualPreferences()
  const opacity = useRef(new Animated.Value(1)).current
  const id = toast?.id
  useEffect(() => {
    if (id === undefined || reduceAnimations) { opacity.setValue(1); return }
    opacity.setValue(0)
    Animated.timing(opacity, { toValue: 1, duration: motion.fadeMs, useNativeDriver: false }).start()
  }, [id, reduceAnimations, opacity])
  if (!toast) return null
  return (
    <View pointerEvents="box-none" style={[styles.wrap, { bottom: TAB_BAR_HEIGHT + insets.bottom + spacing.md }]}>
      <Animated.View style={[styles.toast, { opacity }]}>
        <Pressable testID="toast" accessibilityRole="alert" accessibilityLiveRegion="polite" aria-live="polite" onPress={hideToast} style={styles.press}>
          <View style={[styles.bar, { backgroundColor: accent[toast.tone] }]} />
          <View style={styles.text}><Text kind="label" tone="onDark">{toast.text}</Text></View>
        </Pressable>
      </Animated.View>
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: spacing.xl, right: spacing.xl, alignItems: 'center' },
  toast: { width: '100%', maxWidth: 440, backgroundColor: colors.toast, borderRadius: radius.card, overflow: 'hidden' },
  press: { flexDirection: 'row', alignItems: 'center', minHeight: minTouch },
  bar: { alignSelf: 'stretch', width: 4 },
  text: { flex: 1, paddingHorizontal: spacing.lg, paddingVertical: spacing.md }
})
