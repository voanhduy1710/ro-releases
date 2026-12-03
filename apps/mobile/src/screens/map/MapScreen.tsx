import { placeOf } from '@ro-idle/game-core'
import { useCallback, useMemo, useState } from 'react'
import { SectionList, View } from 'react-native'
import { Button } from '../../ui/Button.tsx'
import { Popup } from '../../ui/Popup.tsx'
import { Scroller } from '../../ui/Scroller.tsx'
import { RoamPanel } from './RoamPanel.tsx'
import { mapRegion, mapRegionName, mapKind } from './map-areas.ts'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { mapDisplayName } from '../../data/map-names.ts'
import { getGameData } from '../../data/game-data.ts'
import { useGame, useWatchedParty } from '../../store/use-game.ts'
import { Text } from '../../ui/Text.tsx'
import { TextField } from '../../ui/TextField.tsx'
import { Window } from '../../ui/Window.tsx'
import { colors } from '../../ui/theme.ts'
import { MapDetailPopup } from './MapDetailPopup.tsx'
import { MapRowItem } from './MapRowItem.tsx'
import { PartyPanel } from './PartyPanel.tsx'
import { mapRows, type MapRow } from './map-rows.ts'

const data = getGameData()

/**
 * The Party tab in this stage: where the party is and what it is doing, then the farmable maps (reachable ones
 * first, nearest first) with a search box. A tap on a map opens its details and the Go here button.
 */
export function MapScreen({ partyId: chosenId }: { partyId?: string } = {}) {
  const insets = useSafeAreaInsets()
  // Stage 4 Task 9: a party's page opens this for that party (`partyId`) without changing the watched one.
  const watched = useWatchedParty()
  const chosen = useGame((store) => (chosenId === undefined ? undefined : store.state.parties[chosenId]))
  const party = chosenId === undefined ? watched : chosen
  const partyId = party?.id ?? null
  const members = party?.members
  // Strings and numbers, so the list is worked out again only when the party moves a map or the leader levels.
  const place = useGame((store) => (partyId === null || store.state.parties[partyId] === undefined ? '' : placeOf(store.state.parties[partyId], store.state.clockMs)))
  const level = useGame((store) => store.state.characters[members?.[0] ?? '']?.baseLevel ?? 1)
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<string | null>(null)
  const [region, setRegion] = useState('All')
  const [kind, setKind] = useState<'All' | 'Field' | 'Dungeon'>('All')
  const [choosingArea, setChoosingArea] = useState(false)
  const [roamEditor, setRoamEditor] = useState(false)
  const [roamMaps, setRoamMaps] = useState<string[]>([])
  const rows = useMemo(() => (place === '' ? [] : mapRows(data, { from: place, level, query, nameOf: mapDisplayName })), [place, level, query])
  const regions = useMemo(() => [...new Set(rows.map(r => mapRegion(data, r.map)))].sort(), [rows])
  const filtered = useMemo(() => rows.filter(r => (region === 'All' || mapRegion(data, r.map) === region) && (kind === 'All' || mapKind(r.map) === kind)), [rows, region, kind])
  const sections = useMemo(() => [...new Set(filtered.map(r => mapRegion(data, r.map)))].sort().map(area => ({ title: area, data: filtered.filter(r => mapRegion(data, r.map) === area) })), [filtered])
  const pickedRow: MapRow | null = picked === null ? null : (rows.find((row) => row.map === picked) ?? null)
  const open = useCallback((map: string) => setPicked(map), [])
  const target = party?.targetMap ?? null

  return (
    <View style={{ flex: 1, backgroundColor: colors.screen.b, paddingTop: insets.top + 8, paddingHorizontal: 12 }}>
      {party === undefined ? (
        <Window title="No party yet">
          <Text>Create a character first: its party will choose where to farm here.</Text>
        </Window>
      ) : (
        <>
          {roamEditor ? <Text kind="small">{party.name} · {mapDisplayName(place)} · {party.members.length} members</Text> : <PartyPanel party={party} />}
          <RoamPanel partyId={party.id} maps={roamMaps} areaMaps={filtered.map(r => r.map)} expanded={roamEditor} onToggle={() => setRoamEditor(!roamEditor)} onUseArea={() => setRoamMaps(filtered.map(r => r.map))} onClear={() => setRoamMaps([])} />
          <View style={{ height: 8 }} />
          <TextField value={query} onChangeText={setQuery} placeholder="Search maps, monsters or drops" accessibilityLabel="Search maps" testID="map-search" />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
            <Button label={`Area: ${region === 'All' ? 'All' : mapRegionName(region)}`} onPress={() => setChoosingArea(true)} />
            {(['All', 'Field', 'Dungeon'] as const).map(k => <Button key={k} label={k} selected={kind === k} onPress={() => setKind(k)} />)}
          </View>
          <SectionList
            style={{ flex: 1, minHeight: 180, marginTop: 8, backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.panelBorder, borderRadius: 10 }}
            contentContainerStyle={{ paddingHorizontal: 8 }}
            sections={sections}
            stickySectionHeadersEnabled={false}
            renderSectionHeader={({ section }) => <Text kind="heading">{mapRegionName(section.title)}</Text>}
            keyExtractor={(row) => row.map}
            renderItem={({ item }) => <View><MapRowItem row={item} current={item.map === target} onPress={open} partyId={party.id} />{roamEditor ? <Button label={`${roamMaps.includes(item.map) ? `${roamMaps.indexOf(item.map) + 1}. Selected` : 'Add to roam'}`} selected={roamMaps.includes(item.map)} onPress={() => setRoamMaps(roamMaps.includes(item.map) ? roamMaps.filter(m => m !== item.map) : [...roamMaps, item.map])} /> : null}</View>}
            initialNumToRender={12}
            windowSize={7}
            ListEmptyComponent={
              <View style={{ padding: 16 }}>
                <Text tone="muted">No map matches.</Text>
              </View>
            }
          />
          <Popup visible={choosingArea} title="Choose an area" onRequestClose={() => setChoosingArea(false)} buttons={[{ label: 'Close', onPress: () => setChoosingArea(false) }]}>
            <Scroller style={{ maxHeight: 360 }}>
              {['All', ...regions].map(r => <Button key={r} label={r === 'All' ? 'All areas' : mapRegionName(r)} selected={region === r} onPress={() => { setRegion(r); setChoosingArea(false) }} />)}
            </Scroller>
          </Popup>
          <MapDetailPopup
            row={pickedRow}
            data={data}
            partyId={party.id}
            current={pickedRow !== null && pickedRow.map === target}
            townName={mapDisplayName}
            onClose={() => setPicked(null)}
          />
        </>
      )}
    </View>
  )
}
