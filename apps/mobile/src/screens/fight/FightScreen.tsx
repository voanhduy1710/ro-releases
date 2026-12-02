import { View } from 'react-native'
import { useRouter } from 'expo-router'
import { Button } from '../../ui/Button.tsx'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useWatchedParty } from '../../store/use-game.ts'
import { useBoxSize } from '../../ui/art.tsx'
import { Scroller } from '../../ui/Scroller.tsx'
import { Window } from '../../ui/Window.tsx'
import { colors } from '../../ui/theme.ts'
import { ActivityBanner } from './ActivityBanner.tsx'
import { CompactStatusGrid, usesCompactGrid } from './CompactStatusGrid.tsx'
import { FeedLog } from './FeedLog.tsx'
import { FightHeader } from './FightHeader.tsx'
import { FightScene } from './FightScene.tsx'
import { NoCharacter } from './NoCharacter.tsx'
import { PartySwitcher } from './PartySwitcher.tsx'
import { StatusRow } from './StatusRow.tsx'
import { useScene } from './use-scene.ts'

/**
 * The Fight tab: header with the party switcher, the banner, the scene, then the party panel and the log. Reads the
 * watched party and the event feed; it decides nothing about the fight. Look A (the client's windows).
 */
export function FightScreen() {
  const router = useRouter()
  const party = useWatchedParty()
  const insets = useSafeAreaInsets()
  const { size, onLayout } = useBoxSize()
  const { scene, wakes, drop } = useScene(party?.id ?? null)
  return (
    <View style={{ flex: 1, backgroundColor: colors.screen.a, paddingTop: insets.top }} onLayout={onLayout}>
      {party === undefined ? (
        <NoCharacter />
      ) : (
        <>
          <PartySwitcher />
          <FightHeader party={party} />
          <View style={{ paddingHorizontal: 6 }}><Button label="MVP boss hunts" onPress={() => router.push('/bosses')} testID="fight-bosses" /></View>
          <ActivityBanner partyId={party.id} />
          <View style={{ height: 6 }} />
          {size === null ? null : <FightScene party={party} width={size.width} scene={scene} wakes={wakes} drop={drop} />}
          <Scroller contentStyle={{ padding: 4, gap: 6 }}>
            <Window title="Party">
              {usesCompactGrid(party.members.length) ? (
                <CompactStatusGrid party={party} scene={scene} />
              ) : (
                party.members.map((id) => <StatusRow key={id} characterId={id} party={party} scene={scene} />)
              )}
            </Window>
            <Window title="Log">
              <FeedLog partyId={party.id} />
            </Window>
          </Scroller>
        </>
      )}
    </View>
  )
}
