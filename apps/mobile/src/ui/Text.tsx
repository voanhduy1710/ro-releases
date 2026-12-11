import type { ReactNode } from 'react'
import { Text as NativeText, type StyleProp, type TextStyle } from 'react-native'
import { colors, textSizes, toneColors, type TextKind, type TextTone } from './theme.ts'

interface Props {
  kind?: TextKind
  tone?: TextTone
  children: ReactNode
  numberOfLines?: number
  style?: StyleProp<TextStyle>
  /** `header` marks a dialog or section title for screen readers; `alert` a message to announce at once. */
  accessibilityRole?: 'header' | 'alert'
  testID?: string
}

/** The kit's text: one of six sizes and one of six colours, in the phone's own sans-serif. */
export function Text({ kind = 'body', tone = 'normal', children, numberOfLines, style, accessibilityRole, testID }: Props) {
  const size = textSizes[kind]
  return (
    <NativeText
      testID={testID}
      accessibilityRole={accessibilityRole}
      numberOfLines={numberOfLines}
      style={[
        {
          fontSize: size.fontSize,
          lineHeight: size.lineHeight,
          fontWeight: size.bold ? '700' : '400',
          color: toneColors[tone],
          includeFontPadding: false,
          fontVariant: kind === 'number' ? ['tabular-nums'] : undefined
        },
        tone === 'onDark' ? { textShadowColor: colors.textShadow, textShadowOffset: { width: 1, height: 1 }, textShadowRadius: 0 } : null,
        style
      ]}
    >
      {children}
    </NativeText>
  )
}
