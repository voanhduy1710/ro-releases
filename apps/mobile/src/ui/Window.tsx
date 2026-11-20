import type { ReactNode } from 'react'
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'
import { ArtImage, useBoxSize } from './art.tsx'
import { NineSliceArt, ThreeSliceArt, trio } from './FrameArt.tsx'
import { useLook } from './look.tsx'
import { Text } from './Text.tsx'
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

/** A panel with an optional title bar: the client's nine-slice window in look A, a flat rounded panel in look B. */
export function Window({ variant, ...rest }: Props) {
  return useLook(variant) === 'a' ? <ArtWindow {...rest} /> : <FlatWindow {...rest} />
}

type Inner = Omit<Props, 'variant'>

function ArtWindow({ title, onClose, children, style, contentStyle }: Inner) {
  const { size, onLayout } = useBoxSize()
  return (
    <View style={[styles.window, style]} onLayout={onLayout}>
      {size ? <NineSliceArt width={size.width} height={size.height} /> : null}
      {title !== undefined && size ? (
        <View style={styles.titleBar}>
          <ThreeSliceArt pieces={trio('titlebar_')} width={size.width} height={titleHeight} scale={2} />
          <Text kind="title" style={{ color: colors.navy, marginLeft: 12, flex: 1 }} numberOfLines={1}>
            {title}
          </Text>
          {onClose ? <ClosePress onClose={onClose} look="a" /> : null}
        </View>
      ) : null}
      <View
        style={[
          { paddingHorizontal: frameBorder + 2, paddingBottom: frameBorder, paddingTop: title !== undefined ? titleHeight + 8 : frameBorder + 2 },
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
      {title !== undefined ? (
        <View style={styles.flatTitle}>
          <Text kind="title" style={{ color: colors.navy, flex: 1 }} numberOfLines={1}>
            {title}
          </Text>
          {onClose ? <ClosePress onClose={onClose} look="b" /> : null}
        </View>
      ) : null}
      <View style={[{ padding: 10 }, contentStyle]}>{children}</View>
    </View>
  )
}

function ClosePress({ onClose, look }: { onClose: () => void; look: Look }) {
  return (
    <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" style={styles.close}>
      {look === 'a' ? <ArtImage name="sys_close_a" scale={2} /> : <Text kind="heading">x</Text>}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  window: { position: 'relative' },
  titleBar: { position: 'absolute', left: 0, top: 0, right: 0, height: titleHeight, flexDirection: 'row', alignItems: 'center' },
  close: { width: minTouch, height: minTouch, alignItems: 'center', justifyContent: 'center', marginRight: 4 },
  flat: { backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.panelBorder, borderRadius: 10, overflow: 'hidden' },
  flatTitle: {
    height: 36,
    paddingLeft: 12,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.titleFlat,
    borderBottomWidth: 1,
    borderBottomColor: colors.titleLine
  }
})
