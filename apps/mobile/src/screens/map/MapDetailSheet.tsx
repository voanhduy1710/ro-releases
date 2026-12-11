import { memo, useMemo } from 'react'
import { StyleSheet, View } from 'react-native'
import type { GameData, Settings } from '@ro-idle/game-core'
import { SpriteView } from '../../render/SpriteView.tsx'
import { gameStore, useGame } from '../../store/use-game.ts'
import { Button } from '../../ui/Button.tsx'
import { ChipTag, type TagTone } from '../../ui/Chip.tsx'
import { Sheet } from '../../ui/Sheet.tsx'
import { Text } from '../../ui/Text.tsx'
import { colors, radius, spacing } from '../../ui/theme.ts'
import { MinimapPicture } from '../fight/Minimap.tsx'
import { monsterSheetOf } from '../fight/sheets.ts'
import { rateText } from '../more/rates-model.ts'
import { lossText, sendLosesFight } from '../party/party-rows.ts'
import { ElementChip } from './ElementChip.tsx'
import { leavesTrainingGround, trainingWarning } from './go-here.ts'
import { mapDetails, type Behaviour, type MonsterFacts } from './map-details.ts'
import { difficultyText, tripText, type MapRow } from './map-rows.ts'
import { useGoHere } from './use-go-here.tsx'

interface Props {
  row: MapRow | null
  data: GameData
  partyId: string
  /** The party is farming this map already. */
  current: boolean
  /** The game's exp and drop rates (`state.settings`): chances and exp are shown at them. */
  rates: Settings
  townName(town: string): string
  /** The map is in the roam list being edited. */
  inRoam: boolean
  onAddToRoam(map: string): void
  onClose: () => void
  /** Called after Go here sent the party (the Fight map sheet closes then). */
  onSent?: () => void
}

const behaviourTag: Record<Behaviour, { text: string; tone: TagTone }> = {
  aggressive: { text: 'Aggressive', tone: 'bad' },
  assist: { text: 'Assist', tone: 'warn' },
  passive: { text: 'Passive', tone: 'good' }
}

const SPRITE_W = 48
const SPRITE_H = 64
const MINIMAP_W = 76

const number = (value: number) => value.toLocaleString('en-US')

/**
 * Everything about one map in a bottom sheet: place name, code and minimap; the warnings Go here would raise; each
 * monster with every drop and its chance and the exp of a kill at the game's current rates; then Go here and Add to roam.
 */
export function MapDetailSheet({ row, data, partyId, current, rates, townName, inRoam, onAddToRoam, onClose, onSent }: Props) {
  const map = row?.map ?? null
  const details = useMemo(() => (map === null ? null : mapDetails(data, map, rates)), [map, data, rates])
  const goHere = useGoHere()
  // Primitives only: the sheet is not drawn again on every blow of the party's fight.
  const leaves = useGame((store) => {
    const party = store.state.parties[partyId]
    return map !== null && party !== undefined && leavesTrainingGround(party, map)
  })
  const fightLoss = useGame((store) => {
    const party = store.state.parties[partyId]
    return map === null || row === null ? '' : lossText(`Sending ${party?.name ?? partyId} to ${row.name}`, sendLosesFight(party, map))
  })
  // The full text names the job items still to collect there: read once when the sheet opens on this map.
  const training = useMemo(() => {
    if (!leaves) return null
    const { state, data: gameData } = gameStore.getState()
    const party = state.parties[partyId]
    return party === undefined ? null : trainingWarning(state, gameData, party)
  }, [leaves, partyId])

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
  const trip = tripText(row?.travelMs ?? 0)
  const goLabel = row === null ? 'Go here' : current ? 'Farming here' : !row.reachable ? 'No route yet' : trip === 'here' ? 'Go here' : `Go here · ${trip}`
  const footer =
    row === null ? null : (
      <View style={styles.footer}>
        <Button label={inRoam ? 'In roam' : 'Add to roam'} disabled={inRoam} onPress={() => onAddToRoam(row.map)} style={styles.footerButton} />
        <Button primary label={goLabel} disabled={!row.reachable || current} onPress={go} style={styles.footerButton} />
      </View>
    )

  return (
    <>
      {goHere.popup}
      <Sheet visible={row !== null} title={row?.name ?? ''} onRequestClose={close} footer={footer} testID="map-detail">
        {row === null || details === null ? null : (
          <>
            <View style={styles.header}>
              <View style={styles.headerText}>
                <Text kind="small" tone={row.reachable ? 'muted' : 'bad'}>
                  {row.map} · {row.reachable ? `${row.hops} ${row.hops === 1 ? 'map' : 'maps'} away, ${tripText(row.travelMs ?? 0)}` : 'no route yet from where the party is'}
                </Text>
                {row.difficulty !== null ? <Text kind="small" tone="muted">{difficultyText[row.difficulty]} for the leader</Text> : null}
                {details.town !== null ? <Text kind="small">Nearest town: {townName(details.town)}</Text> : null}
                <Text kind="small" tone="muted">Exp {rateText(rates.expRate)} · Drop {rateText(rates.dropRate)} (server rates)</Text>
              </View>
              <View style={styles.minimap}>
                <MinimapPicture map={row.map} testID="map-detail-minimap" />
              </View>
            </View>
            {training !== null ? <Warning text={training} /> : null}
            {fightLoss !== '' ? <Warning text={fightLoss} /> : null}
            {goHere.error !== null ? <Text tone="bad">{goHere.error}</Text> : null}
            {details.monsters.map((monster) => <MonsterRow key={monster.id} monster={monster} />)}
          </>
        )}
      </Sheet>
    </>
  )
}

function Warning({ text }: { text: string }) {
  return (
    <View style={styles.warning}>
      <Text kind="small" tone="bad">{text}</Text>
    </View>
  )
}

/** One monster: still sprite, name, level, element, behaviour; HP and exp at rate; every drop with its chance. */
const MonsterRow = memo(function MonsterRow({ monster }: { monster: MonsterFacts }) {
  const tag = behaviourTag[monster.behaviour]
  return (
    <View style={styles.monster}>
      <View style={styles.monsterHead}>
        {/* Still frame at native scale: no clock runs for a sheet row. */}
        <SpriteView sheet={monsterSheetOf(monster.aegisName)} label={monster.name} group="idle" facing={0} frame={0} startedAtMs={0} width={SPRITE_W} height={SPRITE_H} />
        <View style={styles.monsterText}>
          <View style={styles.tags}>
            <Text kind="heading" style={{ flexShrink: 1 }}>{monster.name}</Text>
            <Text kind="small" tone="muted">Lv {monster.level}</Text>
          </View>
          <View style={styles.tags}>
            <ElementChip element={monster.element} />
            <ChipTag text={tag.text} tone={tag.tone} />
            {monster.isBoss ? <ChipTag text="Boss" tone="bad" /> : null}
          </View>
          <Text kind="small" tone="muted">
            HP {number(monster.hp)} · Base {number(monster.expAtRate.base)} · Job {number(monster.expAtRate.job)} (alone)
          </Text>
        </View>
      </View>
      {monster.drops.map((drop, index) => (
        // An item can have two lines (Poring's Apple): the index keeps the keys apart.
        <View key={`${drop.itemId}-${index}`} style={styles.drop}>
          <Text kind="small" style={{ flex: 1 }}>{drop.name}</Text>
          {drop.card ? <ChipTag text="Card" tone="info" /> : null}
          <Text kind="small" tone="muted">{drop.chance}</Text>
        </View>
      ))}
    </View>
  )
})

const styles = StyleSheet.create({
  header: { flexDirection: 'row', gap: spacing.md, alignItems: 'flex-start' },
  headerText: { flex: 1, gap: spacing.sm },
  minimap: { width: MINIMAP_W, borderWidth: 1, borderColor: colors.minimap.border, backgroundColor: colors.minimap.bg },
  warning: { backgroundColor: colors.badBg, borderRadius: radius.card, padding: spacing.md },
  monster: { borderTopWidth: 1, borderTopColor: colors.line, paddingTop: spacing.md, gap: spacing.sm },
  monsterHead: { flexDirection: 'row', gap: spacing.md, alignItems: 'center' },
  monsterText: { flex: 1, gap: spacing.sm },
  tags: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.md },
  drop: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingLeft: SPRITE_W + spacing.md },
  footer: { flexDirection: 'row', gap: spacing.md },
  footerButton: { flex: 1 }
})
