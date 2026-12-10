import type { Element } from '@ro-idle/game-data'
import { View } from 'react-native'
import { Text } from '../../ui/Text.tsx'
import { colors } from '../../ui/theme.ts'

/** Soft background per element, like the mockups' pills. */
const tint: Record<Element, string> = colors.element

/** A small rounded label with an element's name. */
export function ElementChip({ element }: { element: Element }) {
  return (
    <View style={{ backgroundColor: tint[element], borderRadius: 10, paddingHorizontal: 8, minHeight: 20, justifyContent: 'center' }}>
      <Text kind="small">{element}</Text>
    </View>
  )
}
