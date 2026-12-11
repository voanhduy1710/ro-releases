import { useLayoutEffect, useRef } from 'react'
import { Animated, Platform, Pressable, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Text } from './Text.tsx'
import { useVisualPreferences } from './preferences.ts'
import { hideToast, setModalToastHost, useToast, useTopToastLayer } from './toast-store.ts'
import { colors, minTouch, motion, radius, spacing } from './theme.ts'

const TAB_BAR_HEIGHT = 64
const accent = { info: colors.toastInfo, good: colors.toastGood, bad: colors.toastBad } as const

/** The short message above the tab bar: newest replaces older, tap hides, never blocks taps elsewhere. The root host
 *  has no `layer`; a Sheet or Popup passes the id from `useToastLayer`, and only the topmost open host draws. */
export function ToastHost({ layer }: { layer?: number } = {}) {
  const toast = useToast()
  const top = useTopToastLayer()
  const insets = useSafeAreaInsets()
  const visuals = useVisualPreferences()
  const reduceAnimations = visuals.reduceAnimations || visuals.loaded === false
  const opacity = useRef(new Animated.Value(1)).current
  const id = toast?.id
  const shown = toast !== undefined && toast !== null && top === layer
  // A host mounting while a toast is already up (a Sheet or Popup opening) starts from that toast's id: no second fade.
  const seen = useRef(id)
  // Before paint, so a new toast never shows one frame at full opacity before its fade starts.
  useLayoutEffect(() => {
    const isNew = id !== undefined && seen.current !== id
    if (id !== undefined) seen.current = id
    if (!shown || !isNew || reduceAnimations) { opacity.setValue(1); return }
    opacity.setValue(0)
    const run = Animated.timing(opacity, { toValue: 1, duration: motion.fadeMs, useNativeDriver: Platform.OS !== 'web' })
    run.start()
    return () => run.stop()
  }, [id, shown, reduceAnimations, opacity])
  // Every host keeps its status region mounted (empty without a toast, or when another layer is on top), so it exists
  // before its text arrives even when a toast fires in the same commit that closes a Sheet or Popup.
  return (
    <View role="status" aria-live="polite" accessibilityLiveRegion="polite" focusable={false} pointerEvents="box-none" style={[styles.wrap, { bottom: TAB_BAR_HEIGHT + insets.bottom + spacing.md }]}>
      {shown ? (
        <Animated.View style={[styles.toast, { opacity }]}>
          <Pressable testID="toast" accessibilityRole="button" accessibilityLabel={toast.text} accessibilityHint="Dismiss" onPress={hideToast} style={styles.press}>
            <View style={[styles.bar, { backgroundColor: accent[toast.tone] }]} />
            <View style={styles.text}><Text kind="label" tone="onDark">{toast.text}</Text></View>
          </Pressable>
        </Animated.View>
      ) : null}
    </View>
  )
}

setModalToastHost(ToastHost)

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: spacing.xl, right: spacing.xl, alignItems: 'center' },
  toast: { width: '100%', maxWidth: 440, backgroundColor: colors.toast, borderRadius: radius.card, overflow: 'hidden' },
  press: { flexDirection: 'row', alignItems: 'center', minHeight: minTouch },
  bar: { alignSelf: 'stretch', width: 4 },
  text: { flex: 1, paddingHorizontal: spacing.lg, paddingVertical: spacing.md }
})
