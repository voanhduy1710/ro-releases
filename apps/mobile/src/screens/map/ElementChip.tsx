import type { Element } from '@ro-idle/game-data'
import { View } from 'react-native'
import { Text } from '../../ui/Text.tsx'

/** Soft background per element, like the mockups' pills. */
const tint: Record<Element, string> = {
  Neutral: '#e4e6ec',
  Water: '#cfe3fb',
  Earth: '#e6d9b8',
  Fire: '#fbd9c8',
  Wind: '#d8f0d0',
  Poison: '#d4ecc8',
  Holy: '#fbf1bd',
  Dark: '#cdc4dc',
  Ghost: '#d9d4ee',
  Undead: '#d4cfe6'
}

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
