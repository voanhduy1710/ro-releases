import { memo } from 'react'
import { mapDropNames, mapKind } from './map-areas.ts'
import { mapPower, partyPower } from '@ro-idle/game-core'
import { useGame, useWatchedParty } from '../../store/use-game.ts'
import { getGameData } from '../../data/game-data.ts'
import { PowerHint } from '../../ui/PowerHint.tsx'
import { Pressable, StyleSheet, View } from 'react-native'
import { Text } from '../../ui/Text.tsx'
import { colors } from '../../ui/theme.ts'
import { ElementChip } from './ElementChip.tsx'
import { difficultyText, tripText, type Difficulty, type MapRow } from './map-rows.ts'

const hintTone = { easy: 'good', fair: 'info', hard: 'bad', deadly: 'bad' } as const satisfies Record<Difficulty, 'good' | 'info' | 'bad'>

interface Props {
  row: MapRow
  /** The party is farming this map now. */
  current: boolean
  onPress: (map: string) => void
  partyId?: string
}

/** One map in the picker: name, how far, the monsters with level and element, a difficulty hint. Grey when no route. */
export const MapRowItem = memo(function MapRowItem({ row, current, onPress, partyId }: Props) {
  const watched = useWatchedParty()
  const data = getGameData()
  const power = useGame(store => {
    const party = store.state.parties[partyId ?? watched?.id ?? '']
    return party ? partyPower(party, store.state, data) : 0
  })
  return (
    <Pressable onPress={() => onPress(row.map)} accessibilityRole="button" style={[styles.row, !row.reachable && { opacity: 0.55 }]}>
      <View style={styles.head}>
        <Text kind="heading" numberOfLines={2} style={{ flexShrink: 1 }}>
          {row.name}
        </Text>
        <View style={{ flex: 1 }} />
        {current ? (
          <Text kind="small" tone="good">
            farming here
          </Text>
        ) : null}
      </View>
      <Text kind="small" tone={row.reachable ? 'muted' : 'bad'}>
        {row.reachable
          ? `${row.hops} ${row.hops === 1 ? 'map' : 'maps'} away · ${tripText(row.travelMs ?? 0)}`
          : 'no route yet'}
        {row.difficulty !== null ? ' · ' : ''}
        {row.difficulty !== null ? <Text kind="small" tone={hintTone[row.difficulty]}>{difficultyText[row.difficulty]}</Text> : null}
      </Text>
      <View style={styles.monsters}>
        <PowerHint power={power} recommended={mapPower(data, row.map)} />
        {row.monsters.map((monster) => (
          <View key={monster.id} style={styles.monster}>
            <Text kind="small" numberOfLines={1}>
              {monster.name} <Text kind="small" tone="muted">Lv {monster.level}</Text>
            </Text>
            <ElementChip element={monster.element} />
          </View>
        ))}
        {row.moreMonsters > 0 ? (
          <Text kind="small" tone="muted">
            and {row.moreMonsters} more
          </Text>
        ) : null}
      </View>
      <Text kind="small" tone="muted">{mapKind(row.map)} · Drops: {mapDropNames(data, row.map).slice(0, 5).join(', ') || 'none'}</Text>
    </Pressable>
  )
})

const styles = StyleSheet.create({
  row: { paddingVertical: 8, paddingHorizontal: 4, gap: 3, borderBottomWidth: 1, borderBottomColor: colors.line },
  head: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  monsters: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, rowGap: 4 },
  monster: { flexDirection: 'row', alignItems: 'center', gap: 4 }
})
