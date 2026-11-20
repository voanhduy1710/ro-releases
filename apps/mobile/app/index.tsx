import { Redirect } from 'expo-router'
import { View } from 'react-native'
import { useSaveStatus } from '../src/save/app-save.ts'
import { useGame } from '../src/store/use-game.ts'
import { colors } from '../src/ui/theme.ts'

/**
 * The app opens on the Fight tab, or on character creation when the account has no character yet. It waits
 * until the save has been read: a new game must not be mistaken for the player's empty account.
 */
export default function Start() {
  const phase = useSaveStatus((status) => status.phase)
  const hasCharacter = useGame((store) => Object.keys(store.state.characters).length > 0)
  if (phase !== 'ready') return <View style={{ flex: 1, backgroundColor: colors.screen.a }} />
  return <Redirect href={hasCharacter ? '/fight' : '/create'} />
}
