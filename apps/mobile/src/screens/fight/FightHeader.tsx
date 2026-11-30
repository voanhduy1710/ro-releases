import type { Party } from '@ro-idle/game-core'
import { StyleSheet, View } from 'react-native'
import { mapDisplayName } from '../../data/map-names.ts'
import { gameStore, useGame } from '../../store/use-game.ts'
import { Button } from '../../ui/Button.tsx'
import { Text } from '../../ui/Text.tsx'
import { NewCharacterButton } from '../create/NewCharacterButton.tsx'
import { CityWarp } from '../travel/CityWarp.tsx'

/** The party ids in order, as one string so the header draws again only when parties come or go. */
function usePartyIds(): string[] {
  const joined = useGame((store) => Object.keys(store.state.parties).sort().join(','))
  return joined === '' ? [] : joined.split(',')
}

/** The party's name and map with the buttons that change which party is watched, the city list, and the way to a new character. */
export function FightHeader({ party }: { party: Party }) {
  const ids = usePartyIds()
  const at = ids.indexOf(party.id)
  const watch = (offset: number): void => {
    const next = ids[at + offset]
    if (next !== undefined) gameStore.getState().watch(next)
  }
  const members = party.members.length === 1 ? '1 member' : `${party.members.length} members`
  return (
    <View style={styles.bar}>
      <Button label="‹" minWidth={44} disabled={at <= 0} onPress={() => watch(-1)} testID="party-previous" />
      <View style={styles.who}>
        <Text kind="title" tone="onDark" numberOfLines={1}>
          {party.name}
        </Text>
        <Text kind="small" tone="onDark" numberOfLines={3} style={{ textAlign: 'center' }}>
          {mapDisplayName(party.targetMap ?? party.location)} · {members}
        </Text>
      </View>
      <Button label="›" minWidth={44} disabled={at < 0 || at >= ids.length - 1} onPress={() => watch(1)} testID="party-next" />
      <CityWarp partyId={party.id} />
      <NewCharacterButton label="+ New" minWidth={64} />
    </View>
  )
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 4, paddingVertical: 2 },
  who: { flex: 1, alignItems: 'center', minWidth: 0 }
})
