import { useEffect, useRef, type ReactNode } from 'react'
import { Animated, Modal, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useVisualPreferences } from './preferences.ts'
import { useFocusRing } from './Scroller.tsx'
import { Text } from './Text.tsx'
import { colors, motion, radius, spacing } from './theme.ts'

interface Props {
  visible: boolean
  title: string
  onRequestClose: () => void
  children: ReactNode
  /** Sticky, below the scrolling body and above the safe-area inset. */
  footer?: ReactNode
  height?: 'auto' | 'full'
  testID?: string
}

/** A panel that slides up from the bottom, over a dimmed scrim: for pickers and lists. */
export function Sheet({ visible, title, onRequestClose, children, footer, height = 'auto', testID }: Props) {
  const { reduceAnimations } = useVisualPreferences()
  const insets = useSafeAreaInsets()
  const window = useWindowDimensions()
  const slide = useRef(new Animated.Value(window.height)).current
  const focus = useFocusRing()

  useEffect(() => {
    if (!visible || reduceAnimations) return
    slide.setValue(window.height)
    const run = Animated.timing(slide, { toValue: 0, duration: motion.sheetMs, useNativeDriver: false })
    run.start()
    return () => run.stop()
  }, [visible, reduceAnimations, slide, window.height])

  useEffect(() => {
    if (!visible || Platform.OS !== 'web') return
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onRequestClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [visible, onRequestClose])

  if (!visible) return null
  const maxHeight = window.height * (height === 'full' ? 0.92 : 0.85)
  return (
    // On web Escape is handled above; passing the handler here too would close twice (Modal listens on keyup).
    <Modal transparent animationType="none" visible onRequestClose={Platform.OS === 'web' ? noop : onRequestClose}>
      <View style={styles.root}>
        <Pressable testID={testID ? `${testID}-scrim` : undefined} accessibilityLabel="Close" style={styles.scrim} onPress={onRequestClose} />
        <Animated.View
          testID={testID ? `${testID}-panel` : undefined}
          role="dialog"
          aria-modal
          aria-label={title}
          style={[styles.panel, height === 'full' ? { height: maxHeight } : { maxHeight }, reduceAnimations ? null : { transform: [{ translateY: slide }] }]}
        >
          <View style={styles.grab} />
          <View style={styles.titleRow}>
            <Text kind="title" numberOfLines={1} style={styles.title}>{title}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onRequestClose} style={styles.close}>
              <Text kind="title">×</Text>
            </Pressable>
          </View>
          <ScrollView testID={testID ? `${testID}-body` : undefined} style={[styles.body, focus.style]} contentContainerStyle={styles.bodyContent} {...focus.props}>
            {children}
          </ScrollView>
          {footer ? <View style={[styles.footer, { paddingBottom: spacing.lg + insets.bottom }]}>{footer}</View> : <View style={{ height: insets.bottom }} />}
        </Animated.View>
      </View>
    </Modal>
  )
}

function noop() {}

const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFill, justifyContent: 'flex-end' },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: colors.scrim },
  panel: { backgroundColor: colors.sheet, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, overflow: 'hidden' },
  grab: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.grab, marginTop: spacing.md },
  titleRow: { flexDirection: 'row', alignItems: 'center', paddingLeft: spacing.xl, paddingRight: spacing.md },
  title: { flex: 1 },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  body: { flexGrow: 0, flexShrink: 1 },
  bodyContent: { paddingHorizontal: spacing.xl, paddingBottom: spacing.lg, gap: spacing.md },
  footer: { paddingHorizontal: spacing.xl, paddingTop: spacing.lg, gap: spacing.md, backgroundColor: colors.sheet }
})
