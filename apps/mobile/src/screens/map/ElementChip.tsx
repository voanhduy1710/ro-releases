import type { Element } from '@ro-idle/game-data'
import { View } from 'react-native'
import { Text } from '../../ui/Text.tsx'
import { colors } from '../../ui/theme.ts'

/** Soft background per element, like the mockups' pills. */
const tint: Record<Element, string> = colors.element

/** A small rounded label with an element's name. */
export function ElementChip({ element }: { element: Element }) {
  return (
    <View style={{ backgroundColor: tint[element], borderRadius: 9, paddingHorizontal: 7, height: 18, justifyContent: 'center' }}>
      <Text kind="small" style={{ fontSize: 11, lineHeight: 14 }}>
        {element}
      </Text>
    </View>
  )
}
