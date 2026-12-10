import { useEffect, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { WornSlot } from '@ro-idle/game-core'
import { useCharacter, useGame } from '../../store/use-game.ts'
import { Button } from '../../ui/Button.tsx'
import { LookScope } from '../../ui/look.tsx'
import { Scroller } from '../../ui/Scroller.tsx'
import { SegmentedTabs } from '../../ui/SegmentedTabs.tsx'
import { Text } from '../../ui/Text.tsx'
import { Window } from '../../ui/Window.tsx'
import { colors } from '../../ui/theme.ts'
import { jobName } from '../fight/member-view.ts'
import { CompanionsTab } from './CompanionsTab.tsx'
import { EquipmentTab } from './EquipmentTab.tsx'
import { NoticeLine, NoticeProvider, useNotice } from './notice.tsx'
import { RulesTab } from './RulesTab.tsx'
import { SkillsTab } from './SkillsTab.tsx'
import { StatusTab } from './StatusTab.tsx'
import { unspentPoints } from './points-view.ts'

type TabKey = 'status' | 'equipment' | 'skills' | 'rules' | 'allies'

const TABS: { key: TabKey; label: string }[] = [
  { key: 'status', label: 'Status' },
  { key: 'equipment', label: 'Equipment' },
  { key: 'skills', label: 'Skills' },
  { key: 'rules', label: 'Rules' },
  { key: 'allies', label: 'Allies' }
]

const isTabKey = (key: string | undefined): key is TabKey => TABS.some((tab) => tab.key === key)

/** Character ids in the order they were made (`c2` before `c10`). */
const byNumber = (a: string, b: string): number => Number(a.slice(1)) - Number(b.slice(1))

interface Props {
  /** The sub-tab to open (the route's `tab` param); an unknown value is ignored. */
  tab?: string | undefined
  /** The character to show (the route's `id` param); an unknown id is ignored. */
  characterId?: string | undefined
  /** The route's `at` param: new on every push, so the same tab and character are applied again. */
  at?: string | undefined
}

/**
 * Tab 3: one character at a time, chosen from the chips at the top; Status, Equipment, Skills, Rules and Allies (pet,
 * homunculus, mercenary) under them. `/character?tab=rules&id=c1` (Fight's Rules button, a goal) opens a sub-tab on a
 * character; each push (a new `at`) is applied once, after which the player's own choices stand.
 */
export function CharacterScreen({ tab, characterId, at }: Props = {}) {
  return (
    <NoticeProvider>
      <CharacterScreenBody askedTab={tab} askedId={characterId} askedAt={at} />
    </NoticeProvider>
  )
}

function CharacterScreenBody({ askedTab, askedId, askedAt }: { askedTab: string | undefined; askedId: string | undefined; askedAt: string | undefined }) {
  const insets = useSafeAreaInsets()
  const ids = useGame((store) => Object.keys(store.state.characters).sort(byNumber).join(','))
  const [chosen, setChosen] = useState<string | null>(askedId ?? null)
  const [tab, setTab] = useState<TabKey>(isTabKey(askedTab) ? askedTab : 'status')
  // The tab screen stays mounted: a later push with new params must still move it.
  // `askedAt` is new on every push: the same tab or character asked again after the player moved away still applies.
  useEffect(() => {
    if (isTabKey(askedTab)) setTab(askedTab)
  }, [askedTab, askedAt])
  useEffect(() => {
    if (askedId !== undefined) setChosen(askedId)
  }, [askedId, askedAt])
  // A place pressed in the Status tab's Equip window opens the Equipment tab on it.
  const [slot, setSlot] = useState<WornSlot | null>(null)
  const { say } = useNotice()
  const list = ids === '' ? [] : ids.split(',')
  const id = chosen !== null && list.includes(chosen) ? chosen : (list[0] ?? null)
  // A message belongs to what was on screen when it came up.
  useEffect(() => say(null), [tab, id, say])

  return (
    <LookScope surface="lists">
      <View style={[styles.screen, { backgroundColor: colors.screen.b, paddingTop: insets.top + 6 }]}>
        {id === null ? (
          <View style={{ padding: 8 }}>
            <Window title="No character yet">
              <Text kind="body">Create a character on the Fight tab and it will show up here.</Text>
            </Window>
          </View>
        ) : (
          <>
            <View style={styles.chips}>
              {list.map((one) => (
                <Chip key={one} characterId={one} on={one === id} onPress={() => setChosen(one)} />
              ))}
            </View>
            <View style={{ paddingHorizontal: 4 }}>
              <CharacterTabs characterId={id} activeKey={tab} onSelect={setTab} />
            </View>
            <View style={{ paddingHorizontal: 8 }}>
              <NoticeLine />
            </View>
            <Scroller contentStyle={styles.content}>
              <TabBody
                key={id}
                tab={tab}
                characterId={id}
                slot={slot}
                onOpenSlot={(next) => {
                  setSlot(next)
                  setTab('equipment')
                }}
              />
            </Scroller>
          </>
        )}
      </View>
    </LookScope>
  )
}

/** The sub-tab row; Status and Skills carry the character's unspent points. */
function CharacterTabs({ characterId, activeKey, onSelect }: { characterId: string; activeKey: TabKey; onSelect: (key: TabKey) => void }) {
  const character = useCharacter(characterId)
  const points = character === undefined ? { status: 0, skill: 0 } : unspentPoints(character)
  const items = TABS.map((item) => {
    const badge = item.key === 'status' ? points.status : item.key === 'skills' ? points.skill : 0
    return { ...item, testID: `character-tab-${item.key}`, badge, badgeTone: 'warn' as const }
  })
  return <SegmentedTabs items={items} activeKey={activeKey} onSelect={(key) => onSelect(key as TabKey)} variant="underline" />
}

function TabBody({ tab, characterId, slot, onOpenSlot }: { tab: TabKey; characterId: string; slot: WornSlot | null; onOpenSlot: (slot: WornSlot) => void }) {
  const character = useCharacter(characterId)
  if (character === undefined) return null
  switch (tab) {
    case 'status':
      return <StatusTab character={character} onOpenSlot={onOpenSlot} />
    case 'equipment':
      return <EquipmentTab key={slot ?? 'none'} character={character} initialSlot={slot ?? undefined} />
    case 'skills':
      return <SkillsTab character={character} />
    case 'rules':
      return <RulesTab character={character} />
    case 'allies':
      return <CompanionsTab character={character} />
  }
}

/** One character's shared RO button: "Aldric · Swordman". */
function Chip({ characterId, on, onPress }: { characterId: string; on: boolean; onPress: () => void }) {
  const character = useCharacter(characterId)
  const data = useGame((store) => store.data)
  if (character === undefined) return null
  return (
    <Button label={`${character.name} · ${jobName(character, data)}`} selected={on} onPress={onPress} />
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingHorizontal: 8, paddingBottom: 6 },
  content: { padding: 4, paddingBottom: 16 }
})
