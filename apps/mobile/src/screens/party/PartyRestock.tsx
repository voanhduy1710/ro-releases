import { useState } from 'react'
import { View } from 'react-native'
import { getGameData } from '../../data/game-data.ts'
import { useGame } from '../../store/use-game.ts'
import { ListRow } from '../../ui/ListRow.tsx'
import { Text } from '../../ui/Text.tsx'
import { Window } from '../../ui/Window.tsx'
import { colors } from '../../ui/theme.ts'
import { NoticeLine, NoticeProvider } from '../character/notice.tsx'
import { RestockEditor } from '../character/StockWindows.tsx'
import { restockSummary } from '../character/stock-lists.ts'

const data = getGameData()

/** One member: a row with the short restock line; tapped, the same editor as the Character tab opens under it. */
function MemberRestock({ characterId, open, last, onToggle }: { characterId: string; open: boolean; last: boolean; onToggle: () => void }) {
  const character = useGame((store) => store.state.characters[characterId])
  if (character === undefined) return null
  return (
    <View>
      <ListRow
        title={character.name}
        subtitle={restockSummary(character, data)}
        last={last && !open}
        selected={open}
        onPress={onToggle}
        right={<Text tone="muted">{open ? '▲' : '▼'}</Text>}
        testID={`restock-member-${characterId}`}
      />
      {open ? (
        <View style={{ paddingLeft: 8, paddingBottom: 8, borderBottomWidth: last ? 0 : 1, borderBottomColor: colors.line }}>
          <NoticeProvider>
            <RestockEditor character={character} />
            <NoticeLine />
          </NoticeProvider>
        </View>
      ) : null}
    </View>
  )
}

/** The party page's restock panel: what each member buys in town, one collapsible row per member, one open at a time. */
export function PartyRestock({ members }: { members: readonly string[] }) {
  const [openId, setOpenId] = useState<string | null>(null)
  if (members.length === 0) return null
  return (
    <Window title="Restock in town">
      {members.map((id, index) => (
        <MemberRestock key={id} characterId={id} open={openId === id} last={index === members.length - 1} onToggle={() => setOpenId(openId === id ? null : id)} />
      ))}
    </Window>
  )
}
