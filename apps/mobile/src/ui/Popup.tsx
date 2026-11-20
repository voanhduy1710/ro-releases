import type { ReactNode } from 'react'
import { Modal, StyleSheet, View } from 'react-native'
import { Button } from './Button.tsx'
import { Window } from './Window.tsx'
import { colors, type Look } from './theme.ts'

export interface PopupButton {
  label: string
  onPress: () => void
  disabled?: boolean
}

interface FrameProps {
  title: string
  children: ReactNode
  buttons?: PopupButton[]
  variant?: Look
}

/** The popup itself, over a dimmed backdrop that fills its parent. `Popup` puts this in a modal; the kit gallery shows it inline. */
export function PopupFrame({ title, children, buttons = [], variant }: FrameProps) {
  return (
    <View style={styles.scrim}>
      <Window title={title} {...(variant && { variant })} style={styles.window}>
        {children}
        {buttons.length > 0 ? (
          <View style={styles.buttons}>
            {buttons.map((button) => (
              <Button key={button.label} label={button.label} onPress={button.onPress} {...(button.disabled && { disabled: true })} {...(variant && { variant })} style={{ flex: 1 }} />
            ))}
          </View>
        ) : null}
      </Window>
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
  return (
    <Modal transparent animationType="fade" visible={visible} onRequestClose={onRequestClose}>
      <PopupFrame {...frame} />
    </Modal>
  )
}

const styles = StyleSheet.create({
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: colors.scrim, alignItems: 'center', justifyContent: 'center', padding: 20 },
  window: { width: '100%', maxWidth: 360 },
  buttons: { flexDirection: 'row', gap: 8, marginTop: 12 }
})
