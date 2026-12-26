import { useState, type ReactNode, type Ref } from 'react'
import { ScrollView, type NativeSyntheticEvent, type ScrollViewInstance, type StyleProp, type ViewStyle } from 'react-native'
import { colors } from './theme.ts'

interface Props {
  children: ReactNode
  contentStyle?: StyleProp<ViewStyle>
  style?: StyleProp<ViewStyle>
  testID?: string
  /** The scroll box itself, for a screen that scrolls to one of its parts. */
  boxRef?: Ref<ScrollViewInstance>
}

/** Web only: the browser's black focus outline never shows on a scroll box. RN's types lack `'none'`; RN Web takes it. */
const noOutline = { outlineStyle: 'none', outlineWidth: 0 } as unknown as ViewStyle
const ring = { outlineStyle: 'solid', outlineWidth: 2, outlineColor: colors.focus, outlineOffset: -2 } as ViewStyle

function focusVisible(target: unknown): boolean {
  try {
    return typeof (target as Element | null)?.matches === 'function' && (target as Element).matches(':focus-visible')
  } catch {
    return false
  }
}

/** For a scroll box: no outline after a tap or click, a `colors.focus` ring when the keyboard moved focus there
 *  (`:focus-visible` on web; never on native, where scroll boxes take no focus). Spread `props` onto the box and put
 *  `style` last in its style list. */
export function useFocusRing() {
  const [shown, setShown] = useState(false)
  return {
    style: shown ? ring : noOutline,
    props: {
      // Focus on a control inside the box bubbles here too; only the box itself taking focus shows the ring.
      onFocus: (event: NativeSyntheticEvent<unknown>) => setShown(event.target === event.currentTarget && focusVisible(event.target)),
      onBlur: () => setShown(false)
    }
  }
}

/** The kit's vertical scroll container. It fills the space its parent gives it (the parent needs a height: `flex: 1`
 *  inside a column), hides the bar like the mockups, keeps taps working while a keyboard is up, and on web does not
 *  bounce or scroll the page behind it. */
export function Scroller({ children, contentStyle, style, testID, boxRef }: Props) {
  const focus = useFocusRing()
  return (
    <ScrollView
      ref={boxRef}
      testID={testID}
      style={[{ flex: 1, minHeight: 0 }, style, focus.style]}
      contentContainerStyle={contentStyle}
      showsVerticalScrollIndicator={false}
      overScrollMode="never"
      nestedScrollEnabled
      keyboardShouldPersistTaps="handled"
      {...focus.props}
    >
      {children}
    </ScrollView>
  )
}
