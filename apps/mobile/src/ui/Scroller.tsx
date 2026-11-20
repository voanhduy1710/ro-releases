import type { ReactNode } from 'react'
import { ScrollView, type StyleProp, type ViewStyle } from 'react-native'

interface Props {
  children: ReactNode
  contentStyle?: StyleProp<ViewStyle>
  style?: StyleProp<ViewStyle>
}

/** The kit's vertical scroll container. It fills the space its parent gives it (the parent needs a height: `flex: 1`
 *  inside a column), hides the bar like the mockups, keeps taps working while a keyboard is up, and on web does not
 *  bounce or scroll the page behind it. */
export function Scroller({ children, contentStyle, style }: Props) {
  return (
    <ScrollView
      style={[{ flex: 1, minHeight: 0 }, style]}
      contentContainerStyle={contentStyle}
      showsVerticalScrollIndicator={false}
      overScrollMode="never"
      nestedScrollEnabled
      keyboardShouldPersistTaps="handled"
    >
      {children}
    </ScrollView>
  )
}
