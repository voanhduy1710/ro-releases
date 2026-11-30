import { useRouter } from 'expo-router'
import { Switch, View } from 'react-native'
import { isDevBuild } from '../../platform/build-kind.ts'
import { dispatch, useGame } from '../../store/use-game.ts'
import { ListRow } from '../../ui/ListRow.tsx'
import { Text } from '../../ui/Text.tsx'
import { Window } from '../../ui/Window.tsx'
import { colors } from '../../ui/theme.ts'

/**
 * The row that opens the Debug screens (always shown, release builds too), and, in development builds only, the
 * switch for the debug commands (set level, give items). Release builds hide the switch (owner decision L15).
 */
export function DebugSection() {
  const router = useRouter()
  const dev = isDevBuild()
  const on = useGame((store) => store.state.settings.debug)
  return (
    <Window title="Debug">
      {dev ? (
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
      ) : null}
      <ListRow title="Debug screens" subtitle="UI kit, sprites, game loop, self-test" onPress={() => router.push('/debug')} last />
    </Window>
  )
}
