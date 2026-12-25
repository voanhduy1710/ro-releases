import { placeOf } from '@ro-idle/game-core'
import { partyLabel } from '../party/party-rows.ts'
import { memo, useCallback, useMemo, useState } from 'react'
import { SectionList, View } from 'react-native'
import { Button } from '../../ui/Button.tsx'
import { Chip } from '../../ui/Chip.tsx'
import { Popup } from '../../ui/Popup.tsx'
import { Scroller, useFocusRing } from '../../ui/Scroller.tsx'
import { RoamPanel } from './RoamPanel.tsx'
import { mapRegion, mapRegionName, mapKind } from './map-areas.ts'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { mapPlaceName } from '../../data/map-names.ts'
import { getGameData } from '../../data/game-data.ts'
import { useGame } from '../../store/use-game.ts'
import { Text } from '../../ui/Text.tsx'
import { TextField } from '../../ui/TextField.tsx'
import { Window } from '../../ui/Window.tsx'
import { colors, radius, spacing } from '../../ui/theme.ts'
import { MapDetailSheet } from './MapDetailSheet.tsx'
import { MapRowItem } from './MapRowItem.tsx'
import { PartyPanel } from './PartyPanel.tsx'
import { TownButton } from '../travel/TownButton.tsx'
import { mapRows, type MapRow } from './map-rows.ts'
import { ABOVE, headingId, rowId, useRowPlaces } from './row-places.ts'

const data = getGameData()

/** The frame around the rows, drawn piece by piece as they scroll together with what stands above them. */
const rowBox = { backgroundColor: colors.panel, borderColor: colors.panelBorder, borderLeftWidth: 1, borderRightWidth: 1, paddingHorizontal: 8 } as const
const listTop = { height: 8, marginTop: spacing.md, borderTopWidth: 1, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet } as const
const listBottom = { height: 8, marginBottom: spacing.lg, borderBottomWidth: 1, borderBottomLeftRadius: radius.sheet, borderBottomRightRadius: radius.sheet } as const

interface Props {
  /** The party to choose a map for; left out: the watched one. */
  partyId?: string
  /** Called after a party was sent to a map (the Fight sheet closes itself then). */
  onSent?: () => void
  /**
   * Task 3.3: drawn as the body of the Fight map sheet. No status-bar padding and no party panel (the sheet's title
   * names the party); on top a `Town · <town>` row (the Town button's action) and a `Roam…` row that opens the roam
   * editor as a step. The search, chips, list and detail sheet are the same as on the page. Needs a body that does not scroll itself.
   */
  inSheet?: boolean
}

/**
 * The Party tab in this stage: where the party is and what it is doing, then the farmable maps (reachable ones
 * first, nearest first, only the suited ones by default) with a search box. A tap on a map opens its details and the Go here button. It reads only
 * strings and numbers of the party (phase 2 fix 3), so an open list is not drawn again on every blow of its fight.
 */
export const MapScreen = memo(function MapScreen({ partyId: chosenId, onSent, inSheet = false }: Props = {}) {
  const insets = useSafeAreaInsets()
  const focus = useFocusRing()
  // Stage 4 Task 9: a party's page opens this for that party (`partyId`) without changing the watched one.
  const partyId = useGame((store) => {
    const id = chosenId === undefined ? store.watchPartyId : chosenId
    return id !== null && store.state.parties[id] !== undefined ? id : null
  })
  const name = useGame((store) => (partyId === null ? '' : (partyLabel(store.state.parties[partyId]))))
  const memberCount = useGame((store) => (partyId === null ? 0 : (store.state.parties[partyId]?.members.length ?? 0)))
  const target = useGame((store) => (partyId === null ? null : (store.state.parties[partyId]?.targetMap ?? null)))
  const town = useGame((store) => (partyId === null ? '' : (store.state.parties[partyId]?.town ?? '')))
  // Strings and numbers, so the list is worked out again only when the party moves a map or the leader levels.
  const place = useGame((store) => (partyId === null || store.state.parties[partyId] === undefined ? '' : placeOf(store.state.parties[partyId], store.state.clockMs)))
  const level = useGame((store) => store.state.characters[(partyId === null ? undefined : store.state.parties[partyId]?.members[0]) ?? '']?.baseLevel ?? 1)
  // The game's exp and drop rates, as two numbers: the detail sheet shows chances and exp at them.
  const expRate = useGame((store) => store.state.settings.expRate)
  const dropRate = useGame((store) => store.state.settings.dropRate)
  const rates = useMemo(() => ({ expRate, dropRate, debug: false }), [expRate, dropRate])
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<string | null>(null)
  const [region, setRegion] = useState('All')
  const [kind, setKind] = useState<'All' | 'Field' | 'Dungeon'>('All')
  const [suited, setSuited] = useState(true)
  const [byArea, setByArea] = useState(false)
  const [choosingArea, setChoosingArea] = useState(false)
  const [roamEditor, setRoamEditor] = useState(false)
  const [roamMaps, setRoamMaps] = useState<string[]>([])
  // Every map of the search; Suited and the area/kind filters only change what is shown, never what a roam takes.
  const allRows = useMemo(() => (place === '' ? [] : mapRows(data, { from: place, level, query, nameOf: mapPlaceName, sort: byArea ? 'area' : 'near' })), [place, level, query, byArea])
  const rows = useMemo(() => (suited ? allRows.filter(r => r.difficulty === 'easy' || r.difficulty === 'fair') : allRows), [allRows, suited])
  const regions = useMemo(() => [...new Set(allRows.map(r => mapRegion(data, r.map)))].sort(), [allRows])
  const inView = useCallback((r: MapRow) => (region === 'All' || mapRegion(data, r.map) === region) && (kind === 'All' || mapKind(r.map) === kind), [region, kind])
  const filtered = useMemo(() => rows.filter(inView), [rows, inView])
  const areaMaps = useMemo(() => allRows.filter(inView).map(r => r.map), [allRows, inView])
  const sections = useMemo(() => filtered.length === 0 ? [] : !byArea ? [{ title: '', data: filtered }] : [...new Set(filtered.map(r => mapRegion(data, r.map)))].sort().map(area => ({ title: area, data: filtered.filter(r => mapRegion(data, r.map) === area) })), [filtered, byArea])
  const { measured, places } = useRowPlaces(sections, roamEditor)
  const pickedRow: MapRow | null = picked === null ? null : (allRows.find((row) => row.map === picked) ?? null)
  const open = useCallback((map: string) => setPicked(map), [])
  // From the detail sheet: the map joins the roam list and the roam editor opens to show it.
  const addToRoam = useCallback((map: string) => {
    setRoamMaps((maps) => (maps.includes(map) ? maps : [...maps, map]))
    setRoamEditor(true)
    setPicked(null)
  }, [])

  const empty = (
    <View style={[rowBox, { padding: spacing.xl }]}>
      <Text tone="muted">{suited ? 'No suited maps here. Turn off Suited to see all.' : 'No map matches.'}</Text>
    </View>
  )
  const renderRow = (item: MapRow) => (
    <View style={rowBox} onLayout={measured(rowId(item.map, roamEditor))}>
      <MapRowItem row={item} current={item.map === target} onPress={open} partyId={partyId ?? ''} />
      {roamEditor ? <Button label={`${roamMaps.includes(item.map) ? `${roamMaps.indexOf(item.map) + 1}. Selected` : 'Add to roam'}`} selected={roamMaps.includes(item.map)} onPress={() => setRoamMaps(roamMaps.includes(item.map) ? roamMaps.filter(m => m !== item.map) : [...roamMaps, item.map])} /> : null}
    </View>
  )

  // One element for both orders, inside the list: it scrolls away with the rows, so that everything stays reachable in a
  // low window, with the keyboard up or with the tall roam editor open, and the search box and the roam editor keep
  // what was typed when the order changes.
  const head = partyId === null ? undefined : (
    <View onLayout={measured(ABOVE)}>
      {inSheet ? null : roamEditor ? <Text kind="small">{name} · {mapPlaceName(place)} · {memberCount} members</Text> : <PartyPanel partyId={partyId} />}
      {inSheet && !roamEditor ? (
        <View style={{ gap: spacing.md }}>
          <TownButton partyId={partyId} label={`Town · ${mapPlaceName(town)}`} testID="map-sheet-town" {...(onSent === undefined ? {} : { onSent })} />
          <Button label="Roam…" onPress={() => setRoamEditor(true)} testID="map-sheet-roam" />
        </View>
      ) : (
        <RoamPanel partyId={partyId} maps={roamMaps} areaMaps={areaMaps} expanded={roamEditor} onToggle={() => setRoamEditor(!roamEditor)} onUseArea={() => setRoamMaps(areaMaps)} onClear={() => setRoamMaps([])} {...(inSheet && onSent !== undefined ? { onSent } : {})} />
      )}
      <View style={{ height: 8 }} />
      <TextField value={query} onChangeText={setQuery} placeholder="Search maps, monsters or drops" accessibilityLabel="Search maps" testID="map-search" />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Chip label="Suited" selected={suited} onPress={() => setSuited(!suited)} />
        <Chip label="By area" selected={byArea} onPress={() => setByArea(!byArea)} />
        <Button label={`Area: ${region === 'All' ? 'All' : mapRegionName(region)}`} onPress={() => setChoosingArea(true)} />
        {(['All', 'Field', 'Dungeon'] as const).map(k => <Button key={k} label={k} selected={kind === k} onPress={() => setKind(k)} />)}
      </View>
      <View style={[rowBox, listTop]} />
    </View>
  )

  return (
    <View style={inSheet ? { flex: 1 } : { flex: 1, backgroundColor: colors.screen.b, paddingTop: insets.top + 8, paddingHorizontal: 12 }}>
      {partyId === null ? (
        <Window title="No party yet">
          <Text>Create a character first: its party will choose where to farm here.</Text>
        </Window>
      ) : (
        <>
          <SectionList
            testID="map-list"
            style={[{ flex: 1, minHeight: 0 }, focus.style]}
            sections={sections}
            stickySectionHeadersEnabled={false}
            ListHeaderComponent={head}
            renderSectionHeader={({ section }) => (section.title === '' ? null : <View style={rowBox} onLayout={measured(headingId(section.title))}><Text kind="heading">{mapRegionName(section.title)}</Text></View>)}
            keyExtractor={(row) => row.map}
            {...places}
            renderItem={({ item }) => renderRow(item)}
            initialNumToRender={12}
            windowSize={5}
            ListEmptyComponent={empty}
            ListFooterComponent={<View style={[rowBox, listBottom]} />}
            keyboardShouldPersistTaps="handled"
            {...focus.props}
          />
          <Popup visible={choosingArea} title="Choose an area" onRequestClose={() => setChoosingArea(false)} buttons={[{ label: 'Close', onPress: () => setChoosingArea(false) }]}>
            <Scroller style={{ maxHeight: 360 }}>
              {['All', ...regions].map(r => <Button key={r} label={r === 'All' ? 'All areas' : mapRegionName(r)} selected={region === r} onPress={() => { setRegion(r); setChoosingArea(false) }} />)}
            </Scroller>
          </Popup>
          <MapDetailSheet
            row={pickedRow}
            data={data}
            partyId={partyId}
            current={pickedRow !== null && pickedRow.map === target}
            rates={rates}
            townName={mapPlaceName}
            inRoam={pickedRow !== null && roamMaps.includes(pickedRow.map)}
            onAddToRoam={addToRoam}
            onClose={() => setPicked(null)}
            {...(onSent === undefined ? {} : { onSent })}
          />
        </>
      )}
    </View>
  )
})
