import { creationProblem, type Party } from '@ro-idle/game-core'
import { StyleSheet, View } from 'react-native'
import { mapDisplayName } from '../../data/map-names.ts'
import { gameStore, useGame } from '../../store/use-game.ts'
import { Button } from '../../ui/Button.tsx'
import { Text } from '../../ui/Text.tsx'
import { NewCharacterButton } from '../create/NewCharacterButton.tsx'
import { TownButton } from '../travel/TownButton.tsx'
import { townAction } from '../travel/town-view.ts'
import { partyIds } from '../party/party-rows.ts'

/** The party ids in order, as one string so the header draws again only when parties come or go. */
function usePartyIds(): string[] {
  const joined = useGame((store) => partyIds(store.state).join(','))
  return joined === '' ? [] : joined.split(',')
}

/** The party's name and map with the buttons that change which party is watched, the Town button, and the way to a new character. */
export function FightHeader({ party }: { party: Party }) {
  const ids = usePartyIds()
  const newProblem = useGame((store) => creationProblem(store.state))
  const townReason = useGame((store) => {
    const action = townAction(store.state, store.data, party.id)
    return action.kind === 'none' ? action.reason : ''
  })
  const reasons = [townReason === '' ? '' : `Town: ${townReason}`, newProblem === null ? '' : `New character: ${newProblem}`].filter((one) => one !== '').join(' � ')
  const at = ids.indexOf(party.id)
  const watch = (offset: number): void => {
    const next = ids[at + offset]
    if (next !== undefined) gameStore.getState().watch(next)
  }
  const members = party.members.length === 1 ? '1 member' : `${party.members.length} members`
  return (
    <View>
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
      <TownButton partyId={party.id} label="Town" showReason={false} />
      <NewCharacterButton label="+ New" minWidth={64} showReason={false} />
      </View>
      {reasons === '' ? null : <Text kind="small" tone="onDark" numberOfLines={1} style={{ paddingHorizontal: 6, paddingBottom: 4 }}>{reasons}</Text>}
    </View>
  )
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 4, paddingVertical: 2 },
  who: { flex: 1, alignItems: 'center', minWidth: 0 }
})
