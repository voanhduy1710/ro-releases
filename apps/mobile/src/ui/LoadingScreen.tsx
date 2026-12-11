import { Image, View } from 'react-native'
import { Text } from './Text.tsx'
import { colors, spacing } from './theme.ts'

const icon = require('../../assets/icon.png')

/** The plain screen shown until the save is ready (or if it needs attention). Static: nothing animates.
 *  While `busy` it is a progress bar for screen readers; otherwise the text is an alert. */
export function LoadingScreen({ text, busy = true }: { text: string; busy?: boolean }) {
  return (
    <View
      accessibilityRole={busy ? 'progressbar' : undefined}
      aria-busy={busy}
      style={{ flex: 1, backgroundColor: colors.screen.b, justifyContent: 'center', alignItems: 'center', gap: spacing.xl }}
    >
      <Image testID="loading-icon" source={icon} style={{ width: 96, height: 96 }} accessibilityIgnoresInvertColors />
      <Text {...(busy ? {} : { accessibilityRole: 'alert' as const })}>{text}</Text>
    </View>
  )
}
