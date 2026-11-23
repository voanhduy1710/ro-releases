import { useRouter } from 'expo-router'
import { Switch, View } from 'react-native'
import { dispatch, useGame } from '../../store/use-game.ts'
import { ListRow } from '../../ui/ListRow.tsx'
import { Text } from '../../ui/Text.tsx'
import { Window } from '../../ui/Window.tsx'
import { colors } from '../../ui/theme.ts'

/** The switch for the debug commands (set level, give items) and the row that opens the Debug screens. */
export function DebugSection() {
  const router = useRouter()
  const on = useGame((store) => store.state.settings.debug)
  return (
    <Window title="Debug">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingBottom: 6 }}>
        <View style={{ flex: 1 }}>
          <Text kind="heading">Debug commands</Text>
          <Text kind="small" tone="muted">
            Lets the debug tools give items and set levels
          </Text>
        </View>
        <Switch
          value={on}
          onValueChange={(next) => {
            dispatch({ kind: 'setDebug', on: next })
          }}
          accessibilityLabel="Debug commands"
          trackColor={{ false: '#c4cce4', true: colors.accent }}
        />
      </View>
      <ListRow title="Debug screens" subtitle="UI kit, sprites, game loop, self-test" onPress={() => router.push('/debug')} last />
    </Window>
  )
}
