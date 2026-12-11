import { useState } from 'react'
import { Pressable, ScrollView, View } from 'react-native'
import { cityAccessProblem, type PartyId } from '@ro-idle/game-core'
import { mapPlaceName } from '../../data/map-names.ts'
import { dispatch, gameStore, useGame } from '../../store/use-game.ts'
import { Popup } from '../../ui/Popup.tsx'
import { Text } from '../../ui/Text.tsx'
import { showToast } from '../../ui/toast-store.ts'
import { colors } from '../../ui/theme.ts'
import { partyLabel } from '../party/party-rows.ts'
import { cityRows, tripText } from './city-rows.ts'

/**
 * The Kafra-style city list (owner, 2026-11-30, point 8): the Town button opens every town; one tap on a town sends the
 * watched party there (`sendPartyToTown`), by the usual travel rules. It draws no button: `TownButton` owns `open`.
 */
export function CityWarp({ partyId, open, onClose, onSent }: { partyId: PartyId; open: boolean; onClose: () => void; /** Runs after a warp went through. */ onSent?: () => void }) {
  const [problem, setProblem] = useState<string | null>(null)
  // Whole minutes are enough: the costs only change when the party moves or the purse does.
  useGame((store) => Math.floor(store.state.clockMs / 60_000))
  const party = useGame((store) => store.state.parties[partyId])
  const data = useGame((store) => store.data)
  const blocked = cityAccessProblem(data, party)
  const zeny = useGame((store) => store.state.account.zeny)
  const close = (): void => {
    onClose()
    setProblem(null)
  }
  const rows = open ? cityRows(gameStore.getState().state, gameStore.getState().data, partyId, mapPlaceName) : []
  const go = (town: string): void => {
    // Read before the order: naming the town the party stays in is accepted and changes nothing.
    const before = gameStore.getState().state.parties[partyId]
    const already = before !== undefined && before.targetMap === null && before.town === town && before.activity.kind !== 'travelling' && before.location === town
    const error = dispatch({ kind: 'sendPartyToTown', partyId, town })
    if (error === null) {
      showToast(`${partyLabel(before)} ${already ? 'is already in' : 'is on its way to'} ${mapPlaceName(town)}`, 'good')
      close()
      onSent?.()
    } else setProblem(error.message)
  }
  return (
    <>
      <Popup visible={open} title="Kafra: go to a city" onRequestClose={close} buttons={[{ label: 'Close', onPress: close }]}>
        <Text kind="small" tone="muted">{`${party === undefined ? '' : partyLabel(party)} · purse ${zeny.toLocaleString('en-US')} zeny · tap a city to go`}</Text>
        {blocked === null ? null : <Text kind="small" tone="muted">{blocked}</Text>}
        {problem === null ? null : <Text kind="small" tone="bad">{problem}</Text>}
        <ScrollView style={{ maxHeight: 420, marginTop: 6 }} testID="city-list">
          {rows.map((row) => (
            <Pressable
              key={row.town}
              accessibilityRole="button"
              accessibilityState={{ disabled: row.blocked !== null }}
              disabled={row.blocked !== null}
              onPress={() => go(row.town)}
              testID={`city-${row.town}`}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                minHeight: 44,
                paddingHorizontal: 6,
                borderBottomWidth: 1,
                borderBottomColor: colors.line,
                opacity: row.blocked !== null && !row.here ? 0.5 : 1,
                backgroundColor: pressed ? colors.line : 'transparent'
              })}
            >
              <Text kind="body" style={{ flex: 1 }}>{row.name}</Text>
              <Text kind="small" tone={row.here ? 'good' : 'muted'} numberOfLines={2} style={{ maxWidth: 190, textAlign: 'right' }}>
                {tripText(row)}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
        <View style={{ height: 4 }} />
      </Popup>
    </>
  )
}
