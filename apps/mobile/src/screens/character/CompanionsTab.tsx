import type { Character } from '@ro-idle/game-core'
import { View } from 'react-native'
import { HomunculusWindow } from './HomunculusWindow.tsx'
import { MercenaryWindow } from './MercenaryWindow.tsx'
import { PetWindow } from './PetWindow.tsx'

/** Allies: the character's pet, homunculus and mercenary, one window each (stage 6 Tasks 4b, 5, 6). */
export function CompanionsTab({ character }: { character: Character }) {
  return (
    <View style={{ gap: 8 }}>
      <PetWindow character={character} />
      <HomunculusWindow character={character} />
      <MercenaryWindow character={character} />
    </View>
  )
}
