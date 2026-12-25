import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { Animated, Modal, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useVisualPreferences } from './preferences.ts'
import { useFocusRing } from './Scroller.tsx'
import { Text } from './Text.tsx'
import { ModalToastHost, useToastLayer } from './toast-store.ts'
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
  /** False hides the × (a sheet that cannot be closed yet, such as while a summary is still being worked out). */
  closable?: boolean
  /**
   * False for content with a list of its own (FlatList, SectionList): the body is then a plain box of the height that
   * is left, and the list scrolls in it. Inside the sheet's own scroll box a list has no height limit and draws every
   * row. Use it with `height="full"`; everything that may not fit belongs into the list (its header).
   */
  scrolls?: boolean
}

/** A panel that slides up from the bottom, over a dimmed scrim: for pickers and lists. */
export function Sheet({ visible, title, onRequestClose, children, footer, height = 'auto', testID, closable = true, scrolls = true }: Props) {
  const visuals = useVisualPreferences()
  // Preferences not loaded yet count as reduced. Decided when the sheet is closed, so it never slides in late.
  const reducedNow = visuals.reduceAnimations || visuals.loaded === false
  const reducedAtOpen = useRef(reducedNow)
  if (!visible) reducedAtOpen.current = reducedNow
  const reduceAnimations = reducedAtOpen.current
  const insets = useSafeAreaInsets()
  const window = useWindowDimensions()
  const slide = useRef(new Animated.Value(window.height)).current
  // Read at the opening only: a window resize while open must not slide the panel in again.
  const windowHeight = useRef(window.height)
  windowHeight.current = window.height
  const focus = useFocusRing()
  const toastLayer = useToastLayer(visible)

  // Before paint, so a reopened sheet never shows one frame at its old resting place before sliding.
  useLayoutEffect(() => {
    if (!visible || reduceAnimations) return
    slide.setValue(windowHeight.current)
    const run = Animated.timing(slide, { toValue: 0, duration: motion.sheetMs, useNativeDriver: Platform.OS !== 'web' })
    run.start()
    return () => run.stop()
  }, [visible, reduceAnimations, slide])

  if (!visible) return null
  // Not closable: the scrim, Escape and Android back do nothing, as the × is hidden.
  const requestClose = closable ? onRequestClose : () => {}
  const maxHeight = window.height * (height === 'full' ? 0.92 : 0.85)
  return (
    // With no animation RN Web's Modal is active at once and on Escape (keyup) closes only the topmost modal, so a
    // confirm Popup over this sheet closes alone.
    <Modal transparent animationType="none" visible onRequestClose={requestClose}>
      <View style={styles.root}>
        <Pressable testID={testID ? `${testID}-scrim` : undefined} accessible={false} importantForAccessibility="no" aria-hidden style={styles.scrim} onPress={requestClose} />
        <Animated.View
          testID={testID ? `${testID}-panel` : undefined}
          role="dialog"
          aria-modal
          aria-label={title}
          style={[styles.panel, height === 'full' ? { height: maxHeight } : { maxHeight }, reduceAnimations ? null : { transform: [{ translateY: slide }] }]}
        >
          <View style={styles.grab} />
          <View style={styles.titleRow}>
            <Text kind="title" accessibilityRole="header" numberOfLines={1} style={styles.title}>{title}</Text>
            {closable ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onRequestClose} style={styles.close}>
                <Text kind="title">×</Text>
              </Pressable>
            ) : <View style={styles.close} />}
          </View>
          {scrolls ? (
            <ScrollView testID={testID ? `${testID}-body` : undefined} style={[styles.body, focus.style]} contentContainerStyle={styles.bodyContent} {...focus.props}>
              {children}
            </ScrollView>
          ) : (
            <View testID={testID ? `${testID}-body` : undefined} style={styles.plainBody}>{children}</View>
          )}
          {footer ? <View style={[styles.footer, { paddingBottom: spacing.lg + insets.bottom }]}>{footer}</View> : <View style={{ height: insets.bottom }} />}
        </Animated.View>
        <ModalToastHost layer={toastLayer} />
      </View>
    </Modal>
  )
}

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
  plainBody: { flex: 1, minHeight: 0, paddingHorizontal: spacing.xl },
  footer: { paddingHorizontal: spacing.xl, paddingTop: spacing.lg, gap: spacing.md, backgroundColor: colors.sheet }
})
