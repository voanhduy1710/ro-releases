import { useLocalSearchParams } from 'expo-router'
import { CharacterScreen } from '../../src/screens/character/CharacterScreen.tsx'

/**
 * Tab 3: the Character screen (status, equipment, skills, rules, allies). `?tab=<sub>&id=<character>&at=<nonce>` opens
 * a sub-tab on a character; `at` changes on every push, so the same tab and character apply again.
 */
export default function CharacterTab() {
  const { tab, id, at } = useLocalSearchParams<{ tab?: string; id?: string; at?: string }>()
  return (
    <CharacterScreen
      tab={typeof tab === 'string' ? tab : undefined}
      characterId={typeof id === 'string' ? id : undefined}
      at={typeof at === 'string' ? at : undefined}
    />
  )
}
