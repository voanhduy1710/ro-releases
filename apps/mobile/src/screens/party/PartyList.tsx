import { useMemo, useState } from 'react'
import { View } from 'react-native'
import { mapDisplayName } from '../../data/map-names.ts'
import { gameStore, useGame } from '../../store/use-game.ts'
import { Button } from '../../ui/Button.tsx'
import { ListRow } from '../../ui/ListRow.tsx'
import { Text } from '../../ui/Text.tsx'
import { TextField } from '../../ui/TextField.tsx'
import { Window } from '../../ui/Window.tsx'
import { expRateText, holdText, partyRows } from './party-rows.ts'
import { NoteLine, useSend } from './use-send.tsx'

/** What the party list shows of each party, as one string: it is worked out again only when one of these changes. */
function useRowsKey(): string {
  return useGame((store) =>
    Object.values(store.state.parties)
      .map((party) => {
        const activity = party.activity
        const reason = activity.kind === 'held' ? activity.reason : ''
        return [party.id, party.name, party.members.length, party.targetMap ?? '', party.location, activity.kind, reason, party.background?.rates?.measuredAtMs ?? ''].join(':')
      })
      .join(',')
  )
}

/**
 * Stage 4 Task 9: every party - name, size, its map (readable name + code), what it is doing, exp per hour once
 * measured - with a held party flagged red. A tap opens its page; a new empty party is made at the bottom.
 */
export function PartyList({ onOpen }: { onOpen: (partyId: string) => void }) {
  const key = useRowsKey()
  const watched = useGame((store) => store.watchPartyId)
  const rows = useMemo(() => partyRows(gameStore.getState().state, mapDisplayName), [key])
  const [name, setName] = useState('')
  const { note, send } = useSend()
  const create = (): void => {
    const wanted = name.trim() === '' ? `Party ${rows.length + 1}` : name.trim()
    const id = `p${gameStore.getState().state.nextIds.party}`
    if (send({ kind: 'createParty', name: wanted }, `Made ${wanted}.`)) {
      setName('')
      onOpen(id)
    }
  }
  return (
    <View style={{ gap: 8 }}>
      <Window title="Parties">
        {rows.length === 0 ? <Text tone="muted">No party yet. Every new character starts in a party of its own.</Text> : null}
        {rows.map((row, index) => (
          <ListRow
            key={row.partyId}
            testID={`party-row-${row.partyId}`}
            title={`${row.name}${row.partyId === watched ? ' · watched' : ''}`}
            subtitle={`${row.members === 1 ? '1 member' : `${row.members} members`} · ${row.map ?? 'no map chosen'} · ${row.activity} · ${expRateText(row.expPerHour)}`}
            {...(row.held !== null && { reason: holdText(row.held) })}
            last={index === rows.length - 1}
            onPress={() => onOpen(row.partyId)}
            right={<Text kind="heading">›</Text>}
          />
        ))}
      </Window>
      <Window title="New party">
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <View style={{ flex: 1 }}>
            <TextField value={name} onChangeText={setName} placeholder={`Party ${rows.length + 1}`} accessibilityLabel="New party name" testID="new-party-name" />
          </View>
          <Button label="Create" onPress={create} testID="create-party" />
        </View>
        <Text kind="small" tone="muted" style={{ marginTop: 4 }}>
          A new party is empty and waits in Prontera. Add members from its page.
        </Text>
        <NoteLine note={note} />
      </Window>
    </View>
  )
}
