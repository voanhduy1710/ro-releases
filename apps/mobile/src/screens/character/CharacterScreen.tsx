import { useEffect, useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { WornSlot } from '@ro-idle/game-core'
import { useCharacter, useGame } from '../../store/use-game.ts'
import { LookScope } from '../../ui/look.tsx'
import { Scroller } from '../../ui/Scroller.tsx'
import { Tabs } from '../../ui/Tabs.tsx'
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

type TabKey = 'status' | 'equipment' | 'skills' | 'rules' | 'allies'

const TABS: { key: TabKey; label: string }[] = [
  { key: 'status', label: 'Status' },
  { key: 'equipment', label: 'Equipment' },
  { key: 'skills', label: 'Skills' },
  { key: 'rules', label: 'Rules' },
  { key: 'allies', label: 'Allies' }
]

/** Character ids in the order they were made (`c2` before `c10`). */
const byNumber = (a: string, b: string): number => Number(a.slice(1)) - Number(b.slice(1))

/** Tab 3: one character at a time, chosen from the chips at the top; Status, Equipment, Skills, Rules and Allies (pet, homunculus, mercenary) under them. */
export function CharacterScreen() {
  return (
    <NoticeProvider>
      <CharacterScreenBody />
    </NoticeProvider>
  )
}

function CharacterScreenBody() {
  const insets = useSafeAreaInsets()
  const ids = useGame((store) => Object.keys(store.state.characters).sort(byNumber).join(','))
  const [chosen, setChosen] = useState<string | null>(null)
  const [tab, setTab] = useState<TabKey>('status')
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
              <Tabs tabs={TABS} activeKey={tab} onSelect={(key) => setTab(key as TabKey)} />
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

/** One character's pill: "Aldric · Swordman". */
function Chip({ characterId, on, onPress }: { characterId: string; on: boolean; onPress: () => void }) {
  const character = useCharacter(characterId)
  const data = useGame((store) => store.data)
  if (character === undefined) return null
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: on }} onPress={onPress} style={[styles.chip, on && styles.chipOn]}>
      <Text kind="label" style={{ fontWeight: on ? '700' : '400' }} numberOfLines={1}>
        {`${character.name} · ${jobName(character, data)}`}
      </Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingHorizontal: 8, paddingBottom: 6 },
  chip: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 22, backgroundColor: '#eef2fb', borderWidth: 1, borderColor: '#98a8cf' },
  chipOn: { backgroundColor: '#a6beec' },
  content: { padding: 4, paddingBottom: 16 }
})
