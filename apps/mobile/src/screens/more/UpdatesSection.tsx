import { appVersion, updateChecker, useUpdateSnapshot } from '../../app-update/use-app-update'
import { View } from 'react-native'
import Constants from 'expo-constants'
import { Button } from '../../ui/Button.tsx'
import { Text } from '../../ui/Text.tsx'
import { Window } from '../../ui/Window.tsx'

/** The app version from the app config, or "unknown" when the build did not carry one. */
export { appVersion }

/** The installed version, last check status and immediate check button. */
export function UpdatesSection() {
  const snapshot = useUpdateSnapshot()
  return (
    <Window title="Settings">
      <View style={{ gap: 8 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text kind="heading">Version</Text>
          <Text kind="number">{appVersion}</Text>
          <Button label="↻" accessibilityLabel="Check for updates" testID="check-update" minWidth={44} disabled={snapshot.outcome === 'checking'} onPress={() => void updateChecker.checkNow()} />
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text kind="small" tone="muted" style={{ flex: 1 }}>
            {snapshot.message}
          </Text>
          <Text kind="small">Built {String(Constants.expoConfig?.extra?.buildDate ?? 'unknown')}</Text>
        </View>
      </View>
    </Window>
  )
}
