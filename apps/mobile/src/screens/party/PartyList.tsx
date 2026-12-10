import { memo, useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { placeOf } from '@ro-idle/game-core'
import { mapPlaceName } from '../../data/map-names.ts'
import { liveRates } from '../../store/live-earnings.ts'
import { gameStore, useGame } from '../../store/use-game.ts'
import { Button } from '../../ui/Button.tsx'
import { ChipTag } from '../../ui/Chip.tsx'
import { EmptyState } from '../../ui/EmptyState.tsx'
import { Text } from '../../ui/Text.tsx'
import { TextField } from '../../ui/TextField.tsx'
import { colors, minTouch, radius, spacing } from '../../ui/theme.ts'
import { Window } from '../../ui/Window.tsx'
import { earningsOf } from '../fight/earnings-view.ts'
import { partyStateTag } from '../fight/home-view.ts'
import { partyIds } from './party-rows.ts'
import { NoteLine, useSend } from './use-send.tsx'

/** The party ids in order, as one string: the list is laid out again only when parties come or go. */
function useIdsKey(): string {
  return useGame((store) => partyIds(store.state).join(','))
}

/** What a card says about exp per hour; "Measuring…" until the party's rates are known. */
export function cardExpText(baseExpPerHour: number | null): string {
  return baseExpPerHour === null ? 'Measuring…' : `${baseExpPerHour.toLocaleString('en-US')} base exp/h`
}

/**
 * Base exp per hour of one party, as a number or null. The watched party is measured from its live window (the
 * engine forgets its background rates); any other from its background rates. The selector returns a primitive and
 * works the number out at most once per game second, so a card redraws only when the figure changes.
 */
function useCardExp(partyId: string): number | null {
  const [cache] = useState(() => ({ keys: [] as unknown[], value: null as number | null }))
  return useGame((store) => {
    const party = store.state.parties[partyId]
    if (party === undefined) return null
    const keys = [store.live, party.background?.rates, party.members, Math.floor(store.state.clockMs / 1_000)]
    if (keys.every((key, at) => key === cache.keys[at])) return cache.value
    const live = store.live !== null && store.live.partyId === partyId ? liveRates(store.live, store.state.clockMs) : null
    cache.keys = keys
    cache.value = earningsOf(party, store.state, store.data, live)?.baseExpPerHour ?? null
    return cache.value
  })
}

interface CardProps {
  partyId: string
  watched: boolean
  onOpen: (partyId: string) => void
}

/** One party: name, where it is, what it is doing, exp per hour and (once it has lost) the wipe streak. One tap opens its page. */
const PartyCard = memo(function PartyCard({ partyId, watched, onOpen }: CardProps) {
  const name = useGame((store) => store.state.parties[partyId]?.name ?? '')
  const place = useGame((store) => {
    const party = store.state.parties[partyId]
    return party === undefined ? '' : mapPlaceName(placeOf(party, store.state.clockMs))
  })
  const tagKey = useGame((store) => {
    const party = store.state.parties[partyId]
    if (party === undefined) return ''
    const tag = partyStateTag(party, store.data)
    return `${tag.tone}|${tag.text}`
  })
  const wipes = useGame((store) => store.state.parties[partyId]?.wipeStreak ?? 0)
  const exp = useCardExp(partyId)
  const [tone, text] = tagKey.split('|') as ['good' | 'info' | 'warn' | 'bad', string]
  return (
    <Pressable
      testID={`party-row-${partyId}`}
      accessibilityRole="button"
      accessibilityLabel={`${name}${watched ? ', watched' : ''}, ${place}, ${text}`}
      onPress={() => onOpen(partyId)}
      style={styles.card}
    >
      <View style={styles.top}>
        <Text kind="heading" numberOfLines={1} style={styles.name}>{`${name}${watched ? ' · watched' : ''}`}</Text>
        <ChipTag text={text} tone={tone} />
      </View>
      <Text kind="small" tone="muted" numberOfLines={1}>{place}</Text>
      <Text kind="small" tone="muted" numberOfLines={1}>
        {cardExpText(exp)}
        {wipes > 0 ? ` · ${wipes === 1 ? '1 wipe' : `${wipes} wipes`} in a row` : ''}
      </Text>
    </Pressable>
  )
})

/**
 * Task 3.4: one card per party (name, place, state tag, exp/h, wipe streak); a tap opens its page. With no party,
 * an empty state whose "New party" makes one; otherwise a new party is named and made at the bottom.
 */
export function PartyList({ onOpen }: { onOpen: (partyId: string) => void }) {
  const key = useIdsKey()
  const ids = key === '' ? [] : key.split(',')
  const watched = useGame((store) => store.watchPartyId)
  const [name, setName] = useState('')
  const { note, send } = useSend()
  const create = (wantedName: string): void => {
    const wanted = wantedName.trim() === '' ? `Party ${ids.length + 1}` : wantedName.trim()
    const id = `p${gameStore.getState().state.nextIds.party}`
    if (send({ kind: 'createParty', name: wanted }, `Made ${wanted}.`)) {
      setName('')
      onOpen(id)
    }
  }
  if (ids.length === 0) {
    return (
      <View style={{ gap: spacing.md }}>
        <EmptyState text="No party yet" action={{ label: 'New party', onPress: () => create(''), testID: 'create-party' }} />
        <NoteLine note={note} />
      </View>
    )
  }
  return (
    <View style={{ gap: spacing.md }}>
      {ids.map((id) => (
        <PartyCard key={id} partyId={id} watched={id === watched} onOpen={onOpen} />
      ))}
      <Window title="New party">
        <View style={{ flexDirection: 'row', gap: spacing.md, alignItems: 'center' }}>
          <View style={{ flex: 1 }}>
            <TextField value={name} onChangeText={setName} placeholder={`Party ${ids.length + 1}`} accessibilityLabel="New party name" testID="new-party-name" />
          </View>
          <Button label="Create" onPress={() => create(name)} testID="create-party" />
        </View>
        <Text kind="small" tone="muted" style={{ marginTop: spacing.sm }}>
          A new party is empty and waits in Prontera. Add members from its page.
        </Text>
        <NoteLine note={note} />
      </Window>
    </View>
  )
}

const styles = StyleSheet.create({
  card: {
    minHeight: minTouch,
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.panelBorder,
    backgroundColor: colors.panel
  },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  name: { flex: 1 }
})
