import { useCallback, useState } from 'react'
import { View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Scroller } from '../../ui/Scroller.tsx'
import { Tabs } from '../../ui/Tabs.tsx'
import { colors } from '../../ui/theme.ts'
import { MapScreen } from '../map/MapScreen.tsx'
import { Roster } from '../roster/Roster.tsx'
import { PartyDetail } from './PartyDetail.tsx'
import { PartyList } from './PartyList.tsx'

type Page = 'parties' | 'roster' | 'map'
const PAGES: { key: Page; label: string }[] = [
  { key: 'parties', label: 'Parties' },
  { key: 'roster', label: 'Roster' },
  { key: 'map', label: 'Map' }
]

/**
 * Tab 2 (stage 4 Task 9), Look B: Parties (the list, a party's page), Roster (the 30 character cells, build plans) and
 * Map (stage 3's map picker: for the watched party from the tab, for that party from "Choose map" on a party's page,
 * which leaves the watched party and the Fight feed alone).
 */
export function PartyTabScreen() {
  const insets = useSafeAreaInsets()
  const [page, setPage] = useState<Page>('parties')
  const [openId, setOpenId] = useState<string | null>(null)
  // The party the Map page picks for: the one whose page asked (Choose map), or the watched one (the Map tab itself).
  const [mapPartyId, setMapPartyId] = useState<string | null>(null)
  const back = useCallback(() => setOpenId(null), [])
  const chooseMap = useCallback(() => {
    setMapPartyId(openId)
    setPage('map')
  }, [openId])
  return (
    <View style={{ flex: 1, backgroundColor: colors.screen.b, paddingTop: insets.top + 4 }}>
      <View style={{ paddingHorizontal: 12 }}>
        <Tabs
          tabs={PAGES}
          activeKey={page}
          onSelect={(key) => {
            setMapPartyId(null)
            setPage(key as Page)
          }}
        />
      </View>
      {page === 'map' ? (
        // MapScreen pads itself for the status bar again: harmless on the web, a little gap on a phone.
        <View style={{ flex: 1 }}>
          <MapScreen {...(mapPartyId !== null && { partyId: mapPartyId })} />
        </View>
      ) : (
        <Scroller contentStyle={{ paddingHorizontal: 12, paddingBottom: 16, gap: 8 }}>
          {page === 'roster' ? <Roster /> : openId === null ? <PartyList onOpen={setOpenId} /> : <PartyDetail partyId={openId} onBack={back} onChooseMap={chooseMap} />}
        </Scroller>
      )}
    </View>
  )
}
