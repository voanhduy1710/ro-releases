import type { ReactNode } from 'react'
import { Modal, Platform, ScrollView, StyleSheet, View } from 'react-native'
import { Button } from './Button.tsx'
import { useFocusRing } from './Scroller.tsx'
import { Text } from './Text.tsx'
import { useVisualPreferences } from './preferences.ts'
import { ModalToastHost, useToastLayer } from './toast-store.ts'
import { colors, radius, spacing, type Look } from './theme.ts'

export interface PopupButton {
  label: string
  onPress: () => void
  disabled?: boolean
}

interface FrameProps {
  title: string
  children: ReactNode
  /** At most two (confirms and short messages). An older caller passing more still gets every button. */
  buttons?: PopupButton[]
  /** Still accepted from older callers; every popup is the same flat panel now. */
  variant?: Look
}

/** The popup itself, over a dimmed backdrop that fills its parent. `Popup` puts this in a modal; the kit gallery shows it inline. */
export function PopupFrame({ title, children, buttons = [] }: FrameProps) {
  const focus = useFocusRing()
  return (
    <View style={styles.scrim}>
      <View testID="popup-panel" role="dialog" aria-label={title} style={styles.panel}>
        <Text kind="title" accessibilityRole="header" style={styles.title}>{title}</Text>
        <ScrollView testID="popup-body" style={[styles.body, focus.style]} contentContainerStyle={styles.bodyContent} keyboardShouldPersistTaps="handled" {...focus.props}>
          {children}
        </ScrollView>
        {buttons.length > 0 ? (
          <View style={styles.buttons}>
            {buttons.map((button, index) => (
              <Button key={index} label={button.label} onPress={button.onPress} {...(button.disabled && { disabled: true })} style={{ flex: 1 }} />
            ))}
          </View>
        ) : null}
      </View>
    </View>
  )
}

interface Props extends FrameProps {
  visible: boolean
  /** Back button on Android, Escape on web. */
  onRequestClose: () => void
}

/** A dialog over the whole screen: a title, content and buttons. */
export function Popup({ visible, onRequestClose, ...frame }: Props) {
  const toastLayer = useToastLayer(visible)
  const visuals = useVisualPreferences()
  // Not loaded yet counts as reduced: a popup opening at startup must not animate for a player who turned it off.
  const reduceAnimations = visuals.reduceAnimations || visuals.loaded === false
  // RN Web creates a body portal even for an invisible Modal. All portals have
  // the same z-index, so a pre-mounted confirm can sit behind its opener.
  // Mount on opening (also in Electron), so paint order follows opening order.
  // Native Modal already presents on visible; keep its dismissal animation.
  if (Platform.OS === 'web' && !visible) return null
  return (
    // RN Web only activates focus/Escape in onShow, after an animation ends.
    // With no web animation, keyboard ownership follows the portal immediately.
    <Modal transparent animationType={Platform.OS === 'web' || reduceAnimations ? 'none' : 'fade'} visible={visible} onRequestClose={onRequestClose}>
      <PopupFrame {...frame} />
      <ModalToastHost layer={toastLayer} />
    </Modal>
  )
}

const styles = StyleSheet.create({
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: colors.scrim, alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
  panel: {
    width: '100%', maxWidth: 360, maxHeight: '100%', flexShrink: 1,
    backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.panelBorder, borderRadius: radius.sheet, overflow: 'hidden'
  },
  title: { paddingHorizontal: spacing.md, paddingTop: spacing.lg },
  body: { flexGrow: 0, flexShrink: 1 },
  bodyContent: { padding: spacing.md },
  buttons: { flexDirection: 'row', gap: spacing.md, paddingHorizontal: spacing.md, paddingBottom: spacing.md }
})
