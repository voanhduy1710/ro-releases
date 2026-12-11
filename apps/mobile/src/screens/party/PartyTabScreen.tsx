import { useCallback, useState } from 'react'
import { View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Scroller } from '../../ui/Scroller.tsx'
import { colors } from '../../ui/theme.ts'
import { PartyDetail } from './PartyDetail.tsx'
import { PartyList } from './PartyList.tsx'

/**
 * Tab 2 (stage 4 Task 9), Look B: the party list and a party's page. The Roster moved to the Character tab's switcher
 * (Task 4.1), so there are no sub-tabs left. The map is a sheet: "Choose map" on a party's page opens it for that party
 * (Task 3.3), which leaves the watched party and the Fight feed alone.
 */
export function PartyTabScreen() {
  const insets = useSafeAreaInsets()
  const [openId, setOpenId] = useState<string | null>(null)
  const back = useCallback(() => setOpenId(null), [])
  return (
    <View style={{ flex: 1, backgroundColor: colors.screen.b, paddingTop: insets.top + 4 }}>
      <Scroller contentStyle={{ paddingHorizontal: 12, paddingBottom: 16, gap: 8 }}>
        {openId === null ? <PartyList onOpen={setOpenId} /> : <PartyDetail partyId={openId} onBack={back} />}
      </Scroller>
    </View>
  )
}
