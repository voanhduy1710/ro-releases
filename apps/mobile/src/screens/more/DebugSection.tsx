import { useRouter } from 'expo-router'
import { Switch, View } from 'react-native'
import { isDevBuild } from '../../platform/build-kind.ts'
import { dispatch, useGame } from '../../store/use-game.ts'
import { ListRow } from '../../ui/ListRow.tsx'
import { Text } from '../../ui/Text.tsx'
import { Window } from '../../ui/Window.tsx'
import { colors } from '../../ui/theme.ts'

/**
 * Developer-only commands and diagnostics. Release builds return no UI, even with debug in an old save.
 */
export function DebugSection() {
  const router = useRouter()
  const dev = isDevBuild()
  const on = useGame((store) => store.state.settings.debug)
  if (!dev) return null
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
            trackColor={{ false: colors.switchTrackOff, true: colors.accent }}
          />
        </View>
      ) : null}
      <ListRow title="Debug screens" subtitle="UI kit, sprites, game loop, self-test" onPress={() => router.push('/debug')} last />
    </Window>
  )
}
