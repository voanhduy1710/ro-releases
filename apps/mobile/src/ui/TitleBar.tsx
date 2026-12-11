import { PixelRatio, View } from 'react-native'
import { Text } from './Text.tsx'
import type { ReactNode } from 'react'
import { colors, minTouch, titleBarGradient } from './theme.ts'

/** One logical pixel per row, in the owner's exact top-to-bottom order. */
export const titleBarColors = titleBarGradient

/** The 16 dp fill plus the reference's 1 dp black window-border line. */
export const titleBarHeight = 17

/** Drawn Views, with no interpolation or scaled bitmap. Text fits inside the 16 dp fill. */
export function TitleBar({ title, children }: { title: string; children?: ReactNode }) {
  return (
    // Controls reserve space below the fill so their full touch target stays inside its parent.
    <View testID="ro-title-container" style={{ height: children ? minTouch : titleBarHeight }}>
      <View testID="ro-title-bar" style={{ height: titleBarHeight, flexDirection: 'row', alignItems: 'center', paddingLeft: 7, paddingRight: children ? minTouch + 4 : 0, borderBottomWidth: 1, borderColor: colors.black }}>
        {titleBarColors.map((color, i) => (
          <View key={i} testID={`ro-title-stripe-${i}`} pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: PixelRatio.roundToNearestPixel(i), height: PixelRatio.roundToNearestPixel(i + 1) - PixelRatio.roundToNearestPixel(i), backgroundColor: color }} />
        ))}
        <View style={{ width: 9, height: 9, borderRadius: 5, borderWidth: 1, borderColor: colors.titleBar.dotBorder, backgroundColor: colors.titleBar.dot, marginRight: 5 }} />
        <Text kind="small" style={{ position: 'relative', color: colors.titleBar.text, fontWeight: '700', lineHeight: 16, flex: 1 }} numberOfLines={1}>{title}</Text>
        {!children ? <View style={{ width: 9, height: 9, borderRadius: 5, borderWidth: 1, borderColor: colors.titleBar.dotBorder, backgroundColor: colors.titleBar.dot, marginRight: 7 }} /> : null}
      </View>
      {children}
    </View>
  )
}
