import { View } from 'react-native'
import { NewCharacterButton } from '../create/NewCharacterButton.tsx'
import { Text } from '../../ui/Text.tsx'
import { Window } from '../../ui/Window.tsx'

/** Shown while the account has no character (normally the app opens on creation first, so this is a safety net). */
export function NoCharacter() {
  return (
    <View style={{ padding: 12 }}>
      <Window title="No character yet">
        <Text kind="body">There is nobody to watch. Create a character and it will start to fight here.</Text>
        <View style={{ marginTop: 12, alignItems: 'flex-start' }}>
          <NewCharacterButton label="Create character" minWidth={180} />
        </View>
      </Window>
    </View>
  )
}
