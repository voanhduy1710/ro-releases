import { useRouter } from 'expo-router'
import { View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { LookScope } from '../../src/ui/look.tsx'
import { ListRow } from '../../src/ui/ListRow.tsx'
import { Text } from '../../src/ui/Text.tsx'
import { Window } from '../../src/ui/Window.tsx'
import { colors } from '../../src/ui/theme.ts'

/**
 * Tab 5. Task 8c replaces this file's body with save, export / import, the rate setting, updates and the Debug
 * switch (`src/screens/more/…`); it must keep a row that opens `/debug`.
 */
export default function MoreTab() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  return (
    <LookScope surface="lists">
      <View style={{ flex: 1, backgroundColor: colors.screen.b, padding: 12, paddingTop: 12 + insets.top }}>
        <Window title="More">
          <Text kind="body" style={{ marginBottom: 8 }}>
            Save and load, export and import, the rate setting and updates will be here.
          </Text>
          <ListRow title="Debug" subtitle="UI kit, sprites, game loop, self-test" onPress={() => router.push('/debug')} last />
        </Window>
      </View>
    </LookScope>
  )
}
