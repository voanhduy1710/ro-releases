import { View } from 'react-native'
import { NewCharacterButton } from '../create/NewCharacterButton.tsx'
import { Text } from '../../ui/Text.tsx'
import { Window } from '../../ui/Window.tsx'

/** Shown while the account has no character (normally the app opens on creation first, so this is a safety net). */
export function NoCharacter() {
  return (
    <View style={{ padding: 12 }}>
      <Window title="No party to watch">
        <Text kind="body">Create a character to start a party and fight here. Existing characters can join a party from Party.</Text>
        <View style={{ marginTop: 12, alignItems: 'flex-start' }}>
          <NewCharacterButton label="Create character" minWidth={180} />
        </View>
      </Window>
    </View>
  )
}
