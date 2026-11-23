import Constants from 'expo-constants'
import { View } from 'react-native'
import { Button } from '../../ui/Button.tsx'
import { Text } from '../../ui/Text.tsx'
import { Window } from '../../ui/Window.tsx'

/** The app version from the app config, or "unknown" when the build did not carry one. */
export const appVersion: string = Constants.expoConfig?.version ?? 'unknown'

/** The installed version and the Check for updates row. The updater is a later task, so the row is switched off. */
export function UpdatesSection() {
  return (
    <Window title="Updates">
      <View style={{ gap: 8 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text kind="heading">Version</Text>
          <Text kind="number">{appVersion}</Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text kind="small" tone="muted" style={{ flex: 1 }}>
            Arrives with the update system.
          </Text>
          <Button label="Check for updates" disabled minWidth={150} />
        </View>
      </View>
    </Window>
  )
}
