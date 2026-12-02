import type { ReactNode } from 'react'
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'
import { useBoxSize } from './art.tsx'
import { NineSliceArt } from './FrameArt.tsx'
import { useLook } from './look.tsx'
import { Text } from './Text.tsx'
import { TitleBar } from './TitleBar.tsx'
import { colors, minTouch, type Look } from './theme.ts'

/** Height of the art title bar (the client's 17 px bar at 2×). */
const titleHeight = 34
/** Width of the art frame's border: the corner pieces are 14 px. */
const frameBorder = 14

interface Props {
  title?: string
  /** Look A (art frame) or B (flat panel); the screen's look when left out. */
  variant?: Look
  /** Shows a close button in the title bar. */
  onClose?: () => void
  children: ReactNode
  style?: StyleProp<ViewStyle>
  contentStyle?: StyleProp<ViewStyle>
}

/** Client frame in look A, compact drawn frame in B; both use the owner's RO title-bar fill. */
export function Window({ variant, ...rest }: Props) {
  return useLook(variant) === 'a' ? <ArtWindow {...rest} /> : <FlatWindow {...rest} />
}

type Inner = Omit<Props, 'variant'>

function ArtWindow({ title, onClose, children, style, contentStyle }: Inner) {
  const { size, onLayout } = useBoxSize()
  return (
    <View style={[styles.window, style]} onLayout={onLayout}>
      {size ? <NineSliceArt width={size.width} height={size.height} /> : null}
      {title !== undefined ? <View style={[styles.titleBar, onClose !== undefined && { height: minTouch }]}><View style={{ flex: 1 }}><TitleBar title={title}>{onClose ? <ClosePress onClose={onClose} /> : null}</TitleBar></View></View> : null}
      <View
        style={[
          { paddingHorizontal: frameBorder + 2, paddingBottom: frameBorder, paddingTop: title !== undefined ? (onClose ? minTouch : titleHeight) + 8 : frameBorder + 2 },
          contentStyle
        ]}
      >
        {children}
      </View>
    </View>
  )
}

function FlatWindow({ title, onClose, children, style, contentStyle }: Inner) {
  return (
    <View style={[styles.window, styles.flat, style]}>
      {title !== undefined ? <TitleBar title={title}>{onClose ? <ClosePress onClose={onClose} /> : null}</TitleBar> : null}
      <View style={[{ padding: 10 }, contentStyle]}>{children}</View>
    </View>
  )
}

function ClosePress({ onClose }: { onClose: () => void }) {
  return (
    <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" style={styles.close}>
      <View style={{ borderRadius: 8, borderWidth: 1, borderColor: '#4f6998', backgroundColor: '#c1d5f0', width: 16, height: 16, alignItems: 'center', justifyContent: 'center' }}><Text kind="small">×</Text></View>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  window: { position: 'relative' },
  titleBar: { position: 'absolute', left: 0, top: 0, right: 0, height: titleHeight, flexDirection: 'row', alignItems: 'center' },
  close: { width: minTouch, height: minTouch, alignItems: 'center', justifyContent: 'center', marginRight: 4 },
  flat: { backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.panelBorder, borderRadius: 3, overflow: 'hidden' },
})
