import { useLocalSearchParams } from 'expo-router'
import { CharacterScreen } from '../../src/screens/character/CharacterScreen.tsx'

/** Tab 3: the Character screen (status, equipment, skills, rules, allies). `?tab=<sub>&id=<character>` opens a sub-tab on a character. */
export default function CharacterTab() {
  const { tab, id } = useLocalSearchParams<{ tab?: string; id?: string }>()
  return <CharacterScreen tab={typeof tab === 'string' ? tab : undefined} characterId={typeof id === 'string' ? id : undefined} />
}
