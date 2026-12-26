import { useCallback, useState } from 'react'
import { View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useWatchedParty } from '../../store/use-game.ts'
import { useBoxSize } from '../../ui/art.tsx'
import { Scroller } from '../../ui/Scroller.tsx'
import { Window } from '../../ui/Window.tsx'
import { colors, spacing } from '../../ui/theme.ts'
import { MapSheet } from '../map/MapSheet.tsx'
import { ActionRow } from './ActionRow.tsx'
import { ActivityBanner } from './ActivityBanner.tsx'
import { CompactStatusGrid, usesCompactGrid } from './CompactStatusGrid.tsx'
import { EarningsLine } from './EarningsLine.tsx'
import { FeedLog } from './FeedLog.tsx'
import { FightHeader } from './FightHeader.tsx'
import { FightScene } from './FightScene.tsx'
import { GoalStrip } from './GoalStrip.tsx'
import { NoCharacter } from './NoCharacter.tsx'
import { NotSavedStrip } from './NotSavedStrip.tsx'
import { PartyChips } from './PartyChips.tsx'
import { StatusRow } from './StatusRow.tsx'
import { useScene } from './use-scene.ts'

/** The log shows at least two lines (two `small` lines of 16). */
const LOG_MIN_HEIGHT = 32

/**
 * The Fight tab, the game's home. Top for reading: the party chips, the place line, the goal (or held) strip, the
 * banner, the scene and the earnings line; then the party panel and the log, which scroll; bottom for acting: the
 * action row (Map · Town · Rules · Bosses), fixed above the tab bar. Reads the watched party and the event feed; it
 * decides nothing about the fight. Look A (the client's windows). The watched party changes on every blow, so the
 * top lines and the action row take only its id and are memoised: they draw again only when their own words change.
 */
export function FightScreen() {
  const party = useWatchedParty()
  const insets = useSafeAreaInsets()
  const { size, onLayout } = useBoxSize()
  const { scene, wakes, drop } = useScene(party?.id ?? null)
  // Task 3.3: the one map sheet of the Fight home. Map (action row) and Change map (goal strip) open it for the party
  // watched at the tap; the sheet keeps that party while open. The setter is stable, so the memoised rows keep still.
  const [mapFor, setMapFor] = useState<string | null>(null)
  const closeMap = useCallback(() => setMapFor(null), [])
  return (
    <View style={{ flex: 1, backgroundColor: colors.screen.a, paddingTop: insets.top }} onLayout={onLayout}>
      <NotSavedStrip />
      {party === undefined ? (
        <NoCharacter />
      ) : (
        <>
          <PartyChips />
          <FightHeader partyId={party.id} />
          <GoalStrip partyId={party.id} onOpenMap={setMapFor} />
          <ActivityBanner partyId={party.id} />
          <View style={{ height: spacing.md }} />
          {size === null ? null : <FightScene party={party} width={size.width} scene={scene} wakes={wakes} drop={drop} />}
          <EarningsLine partyId={party.id} />
          <Scroller contentStyle={{ padding: spacing.sm, gap: spacing.md }}>
            <Window title="Party">
              {usesCompactGrid(party.members.length) ? (
                <CompactStatusGrid party={party} scene={scene} />
              ) : (
                party.members.map((id) => <StatusRow key={id} characterId={id} party={party} scene={scene} />)
              )}
            </Window>
            <Window title="Log">
              <View style={{ minHeight: LOG_MIN_HEIGHT }}>
                <FeedLog partyId={party.id} />
              </View>
            </Window>
          </Scroller>
          <ActionRow partyId={party.id} onOpenMap={setMapFor} />
        </>
      )}
      <MapSheet visible={mapFor !== null} partyId={mapFor ?? ''} onClose={closeMap} />
    </View>
  )
}
