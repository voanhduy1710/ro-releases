import { useMemo } from 'react'
import { View } from 'react-native'
import { getGameData } from '../../data/game-data.ts'
import { gameStore, useGame } from '../../store/use-game.ts'
import { ListRow } from '../../ui/ListRow.tsx'
import { Popup } from '../../ui/Popup.tsx'
import { Scroller } from '../../ui/Scroller.tsx'
import { Text } from '../../ui/Text.tsx'
import { useMoveConfirm } from './MoveConfirm.tsx'
import { pickRows } from './party-rows.ts'
import { NoteLine, useSend } from './use-send.tsx'

const data = getGameData()

interface Props {
  partyId: string
  visible: boolean
  onClose: () => void
}

/**
 * Stage 4 Task 9: the roster as a pick list for one party - every character not in it, with the party it is in now.
 * A tap moves the character here (`assignToParty`); a fight of the party it leaves is lost, this party's runs on.
 */
export function MemberPicker({ partyId, visible, onClose }: Props) {
  // The characters and their parties as one string: the list is worked out again only when one of them changes.
  const key = useGame((store) =>
    Object.values(store.state.characters)
      .map((one) => `${one.id}:${one.partyId ?? ''}:${one.baseLevel}:${one.job}:${one.jobChange?.toJob ?? ''}`)
      .join(',')
  )
  const rows = useMemo(() => pickRows(gameStore.getState().state, data, partyId), [key, partyId])
  const { note, send, say } = useSend()
  const move = useMoveConfirm()
  const close = (): void => {
    say(null)
    onClose()
  }
  return (
    <Popup visible={visible} title="Add a member" onRequestClose={close} buttons={[{ label: 'Close', onPress: close }]}>
      <Scroller style={{ flexGrow: 0, flexShrink: 1, flexBasis: 'auto', maxHeight: 380 }}>
        {rows.length === 0 ? <Text tone="muted">Every character is in this party already.</Text> : null}
        {rows.map((row, index) => (
          <ListRow
            key={row.characterId}
            testID={`pick-${row.characterId}`}
            title={row.name}
            subtitle={`${row.line} · ${row.from === null ? 'in no party' : `now in ${row.from}`}`}
            {...(row.blocked !== null && { reason: row.blocked })}
            disabled={row.blocked !== null}
            last={index === rows.length - 1}
            onPress={() =>
              move.ask(row.characterId, partyId, () => {
                if (send({ kind: 'assignToParty', characterId: row.characterId, partyId })) close()
              })
            }
          />
        ))}
      </Scroller>
      <View>
        <NoteLine note={note} />
      </View>
      {move.popup}
    </Popup>
  )
}
