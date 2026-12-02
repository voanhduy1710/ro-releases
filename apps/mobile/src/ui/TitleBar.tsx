import { PixelRatio, View } from 'react-native'
import { Text } from './Text.tsx'
import type { ReactNode } from 'react'
import { minTouch } from './theme.ts'

/** One logical pixel per row, in the owner's exact top-to-bottom order. */
export const titleBarColors = [
  '#8494CE', '#B5C6DE', '#B5BDE7', '#CED6EF',
  '#CED6EF', '#B5C6EF', '#9CADDE', '#A5BDE7',
  '#9CB5E7', '#BDCEF7', '#ADC6F7', '#CEDEFF',
  '#BDDEF7', '#DEF7FF', '#C6DEF7', '#D6EFFF',
] as const

/** The 16 dp fill plus the reference's 1 dp black window-border line. */
export const titleBarHeight = 17

/** Drawn Views, with no interpolation or scaled bitmap. Text fits inside the 16 dp fill. */
export function TitleBar({ title, children }: { title: string; children?: ReactNode }) {
  return (
    // Controls reserve space below the fill so their full touch target stays inside its parent.
    <View testID="ro-title-container" style={{ height: children ? minTouch : titleBarHeight }}>
      <View testID="ro-title-bar" style={{ height: titleBarHeight, flexDirection: 'row', alignItems: 'center', paddingLeft: 7, paddingRight: children ? minTouch + 4 : 0, borderBottomWidth: 1, borderColor: '#000000' }}>
        {titleBarColors.map((color, i) => (
          <View key={i} testID={`ro-title-stripe-${i}`} pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: PixelRatio.roundToNearestPixel(i), height: PixelRatio.roundToNearestPixel(i + 1) - PixelRatio.roundToNearestPixel(i), backgroundColor: color }} />
        ))}
        <View style={{ width: 9, height: 9, borderRadius: 5, borderWidth: 1, borderColor: '#4f6998', backgroundColor: '#a9c6ef', marginRight: 5 }} />
        <Text kind="small" style={{ position: 'relative', color: '#172e51', fontWeight: '700', lineHeight: 16, flex: 1 }} numberOfLines={1}>{title}</Text>
        {!children ? <View style={{ width: 9, height: 9, borderRadius: 5, borderWidth: 1, borderColor: '#4f6998', backgroundColor: '#a9c6ef', marginRight: 7 }} /> : null}
      </View>
      {children}
    </View>
  )
}
