import { useCallback, useState } from 'react'
import { View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Scroller } from '../../ui/Scroller.tsx'
import { Tabs } from '../../ui/Tabs.tsx'
import { colors } from '../../ui/theme.ts'
import { Roster } from '../roster/Roster.tsx'
import { PartyDetail } from './PartyDetail.tsx'
import { PartyList } from './PartyList.tsx'

type Page = 'parties' | 'roster'
const PAGES: { key: Page; label: string }[] = [
  { key: 'parties', label: 'Parties' },
  { key: 'roster', label: 'Roster' }
]

/**
 * Tab 2 (stage 4 Task 9), Look B: Parties (the list, a party's page) and Roster (the 30 character cells, build plans;
 * it moves to Character in Task 4.1). The map is a sheet now: "Choose map" on a party's page opens it for that party
 * (Task 3.3), which leaves the watched party and the Fight feed alone.
 */
export function PartyTabScreen() {
  const insets = useSafeAreaInsets()
  const [page, setPage] = useState<Page>('parties')
  const [openId, setOpenId] = useState<string | null>(null)
  const back = useCallback(() => setOpenId(null), [])
  return (
    <View style={{ flex: 1, backgroundColor: colors.screen.b, paddingTop: insets.top + 4 }}>
      <View style={{ paddingHorizontal: 12 }}>
        <Tabs
          tabs={PAGES}
          activeKey={page}
          onSelect={(key) => setPage(key as Page)}
        />
      </View>
      <Scroller contentStyle={{ paddingHorizontal: 12, paddingBottom: 16, gap: 8 }}>
        {page === 'roster' ? <Roster /> : openId === null ? <PartyList onOpen={setOpenId} /> : <PartyDetail partyId={openId} onBack={back} />}
      </Scroller>
    </View>
  )
}
