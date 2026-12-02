import { View } from 'react-native'
import { TimeBankPanel } from './TimeBankPanel.tsx'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { onlineSave, ratesSync } from '../../online/app-online.ts'
import { SaveSection } from '../../save/SaveSection.tsx'
import { Scroller } from '../../ui/Scroller.tsx'
import { colors } from '../../ui/theme.ts'
import { DebugSection } from './DebugSection.tsx'
import { isDevBuild } from '../../platform/build-kind.ts'
import { SettingsPages } from './SettingsPages.tsx'
import { OnlineSaveSection } from './OnlineSaveSection.tsx'
import { RatesSection } from './RatesSection.tsx'
import { UpdatesSection } from './UpdatesSection.tsx'
import { HardResetSection } from './HardResetSection.tsx'

/** Settings, account, saves and information; debug tools exist only in development builds. */
export function MoreScreen() {
  const insets = useSafeAreaInsets()
  return (
    <View style={{ flex: 1, backgroundColor: colors.screen.b, paddingTop: insets.top }}>
      <Scroller contentStyle={{ padding: 12, gap: 10 }}>
        <UpdatesSection />
        <SaveSection />
        <TimeBankPanel />
        <OnlineSaveSection online={onlineSave} />
        <RatesSection status={ratesSync.status} />
        <SettingsPages />
        {isDevBuild() ? <DebugSection /> : null}
        <HardResetSection />
      </Scroller>
    </View>
  )
}
