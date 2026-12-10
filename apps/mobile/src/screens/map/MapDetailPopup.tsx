import { useMemo } from 'react'
import { View } from 'react-native'
import { Popup } from '../../ui/Popup.tsx'
import { Scroller } from '../../ui/Scroller.tsx'
import { Text } from '../../ui/Text.tsx'
import { colors } from '../../ui/theme.ts'
import { ElementChip } from './ElementChip.tsx'
import { useGoHere } from './use-go-here.tsx'
import { mapDetails } from './map-details.ts'
import { difficultyText, tripText, type MapRow } from './map-rows.ts'
import type { GameData } from '@ro-idle/game-core'

interface Props {
  row: MapRow | null
  data: GameData
  partyId: string
  /** The party is farming this map already. */
  current: boolean
  townName(town: string): string
  onClose: () => void
  /** Called after Go here sent the party (phase 2 fix 10: the Fight map sheet closes then). */
  onSent?: () => void
}

/** Everything about one map: the way there, the nearest town, each monster's facts, and the Go here button. */
export function MapDetailPopup({ row, data, partyId, current, townName, onClose, onSent }: Props) {
  const details = useMemo(() => (row === null ? null : mapDetails(data, row.map)), [row, data])
  const goHere = useGoHere()
  const problem = goHere.error
  const close = () => {
    goHere.clear()
    onClose()
  }
  const go = () => {
    if (row !== null) {
      goHere.go(partyId, row.map, row.name, () => {
        close()
        onSent?.()
      })
    }
  }
  return (
    <>
      {goHere.popup}
      <Popup
        visible={row !== null}
        title={row?.name ?? ''}
        onRequestClose={close}
        buttons={[
          { label: 'Close', onPress: close },
          { label: current ? 'Farming here' : 'Go here', onPress: go, disabled: row === null || !row.reachable || current }
        ]}
      >
        {row === null || details === null ? null : (
          <Scroller style={{ flexGrow: 0, flexShrink: 1, flexBasis: 'auto', maxHeight: 380 }} contentStyle={{ gap: 8 }}>
            <Text kind="small" tone={row.reachable ? 'muted' : 'bad'}>
              {row.map} ·{' '}
              {row.reachable ? `${row.hops} ${row.hops === 1 ? 'map' : 'maps'} away, ${tripText(row.travelMs ?? 0)}` : 'no route yet from where the party is'}
              {row.difficulty !== null ? ` · ${difficultyText[row.difficulty]} for the leader` : ''}
            </Text>
            {details.town !== null ? <Text kind="small">Nearest town: {townName(details.town)}</Text> : null}
            {problem !== null ? <Text tone="bad">{problem}</Text> : null}
            {details.monsters.map((monster) => (
              <View key={monster.id} style={{ borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 6, gap: 2 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Text kind="heading" style={{ flexShrink: 1 }}>
                    {monster.name}
                  </Text>
                  <Text kind="small" tone="muted">
                    Lv {monster.level}
                  </Text>
                  <ElementChip element={monster.element} />
                  {monster.isBoss ? (
                    <Text kind="small" tone="bad">
                      boss
                    </Text>
                  ) : null}
                </View>
                <Text kind="small" tone="muted">
                  HP {monster.hp.toLocaleString('en-US')} · exp {monster.baseExp.toLocaleString('en-US')} / {monster.jobExp.toLocaleString('en-US')}
                </Text>
                {monster.drops.length > 0 ? (
                  <Text kind="small" tone="muted">
                    Drops: {monster.drops.join(', ')}
                  </Text>
                ) : null}
              </View>
            ))}
          </Scroller>
        )}
      </Popup>
    </>
  )
}
