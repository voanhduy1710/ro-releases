import { View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { onlineSave, ratesSync } from '../../online/app-online.ts'
import { SaveSection } from '../../save/SaveSection.tsx'
import { Scroller } from '../../ui/Scroller.tsx'
import { colors } from '../../ui/theme.ts'
import { AboutSection } from './AboutSection.tsx'
import { DebugSection } from './DebugSection.tsx'
import { GameSection } from './GameSection.tsx'
import { OnlineSaveSection } from './OnlineSaveSection.tsx'
import { RatesSection } from './RatesSection.tsx'
import { UpdatesSection } from './UpdatesSection.tsx'

/** The More tab: the boss and gear pages, save, rates, updates, about and the debug tools, one panel each. */
export function MoreScreen() {
  const insets = useSafeAreaInsets()
  return (
    <View style={{ flex: 1, backgroundColor: colors.screen.b, paddingTop: insets.top }}>
      <Scroller contentStyle={{ padding: 12, gap: 10 }}>
        <GameSection />
        <SaveSection />
        <OnlineSaveSection online={onlineSave} />
        <RatesSection status={ratesSync.status} />
        <UpdatesSection />
        <AboutSection />
        <DebugSection />
      </Scroller>
    </View>
  )
}
