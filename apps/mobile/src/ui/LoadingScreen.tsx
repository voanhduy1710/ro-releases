import { Image, View } from 'react-native'
import { Text } from './Text.tsx'
import { colors } from './theme.ts'

const icon = require('../../assets/icon.png')

/** The plain screen shown until the save is ready (or if it needs attention). Static: nothing animates. */
export function LoadingScreen({ text }: { text: string }) {
  return (
    <View style={{ flex: 1, backgroundColor: colors.screen.b, justifyContent: 'center', alignItems: 'center', gap: 16 }}>
      <Image testID="loading-icon" source={icon} style={{ width: 96, height: 96 }} accessibilityIgnoresInvertColors />
      <Text>{text}</Text>
    </View>
  )
}
