import { useRouter } from 'expo-router'
import { useMemo, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { mapPlaceName } from '../../data/map-names.ts'
import { dispatch, gameStore, useGame } from '../../store/use-game.ts'
import { Button } from '../../ui/Button.tsx'
import { ItemIcon } from '../../ui/ItemIcon.tsx'
import { Sheet } from '../../ui/Sheet.tsx'
import { Strip } from '../../ui/Strip.tsx'
import { Text } from '../../ui/Text.tsx'
import { colors, radius, spacing } from '../../ui/theme.ts'
import { showToast } from '../../ui/toast-store.ts'
import { withTapNonce } from '../fight/character-route.ts'
import { resumeText } from '../fight/home-view.ts'
import { useSendConfirm } from '../party/SendConfirm.tsx'
import { partiesFightRisk } from '../party/party-rows.ts'
import { zeny } from '../storage/storage-rows.ts'
import { awaySummaryRows, needsYou, topDrops, welcomeLine, type AwayDropRow, type AwayPartyRow, type NeedRow } from './summary-text.ts'

/** Whether a party's row has anything to say: any exp (base or job, gained or lost), level, kill, drop, trip, death, zeny or alert. */
export function didSomething(row: AwayPartyRow): boolean {
  return (
    row.kills !== 0 ||
    row.expTotal.base !== 0 ||
    row.expTotal.job !== 0 ||
    row.levels.length > 0 ||
    row.homunculi.length > 0 ||
    row.drops.length > 0 ||
    row.townTrips !== 0 ||
    row.deaths !== 0 ||
    row.wipes !== 0 ||
    row.zenyEarned !== 0 ||
    row.zenySpent !== 0 ||
    row.flagged
  )
}

const count = (value: number): string => value.toLocaleString('en-US')

/** "+1,240 z / −300 z", leaving out a side that is zero. */
function zenyText(earned: number, spent: number): string {
  const parts: string[] = []
  if (earned !== 0) parts.push(`+${zeny(earned)}`)
  if (spent !== 0) parts.push(`−${zeny(spent)}`)
  return parts.join(' / ')
}

function Tile({ label, value, testID }: { label: string; value: string; testID: string }) {
  return (
    <View testID={testID} style={styles.tile}>
      <Text kind="small" tone="muted" numberOfLines={1}>
        {label}
      </Text>
      <Text kind="number" numberOfLines={1}>
        {value}
      </Text>
    </View>
  )
}

function Drops({ drops }: { drops: AwayDropRow[] }) {
  return (
    <View style={styles.drops}>
      {drops.map((drop) => (
        <View key={drop.itemId} accessible accessibilityLabel={drop.text}>
          <ItemIcon itemId={drop.itemId} name={drop.name} amount={drop.amount} />
        </View>
      ))}
    </View>
  )
}

/** One party's card: four tiles, level changes, what else happened, the drops as icons; a held party is edged red. */
function PartyCard({ row, items }: { row: AwayPartyRow; items: AwayDropRow[] }) {
  const [allItems, setAllItems] = useState(false)
  const events = [
    row.townTrips !== 0 ? `${count(row.townTrips)} ${row.townTrips === 1 ? 'town trip' : 'town trips'}` : '',
    row.deaths !== 0 ? `${count(row.deaths)} ${row.deaths === 1 ? 'death' : 'deaths'}` : '',
    row.wipes !== 0 ? `${count(row.wipes)} ${row.wipes === 1 ? 'wipe' : 'wipes'}` : ''
  ].filter((part) => part !== '')
  const showZeny = row.zenyEarned !== 0 || row.zenySpent !== 0
  return (
    <View testID={`away-${row.partyId}`} style={[styles.card, row.flagged && styles.flagged]}>
      <Text kind="heading" tone={row.flagged ? 'bad' : 'normal'} numberOfLines={1}>
        {row.name}
      </Text>
      <View style={styles.tiles}>
        <Tile label="Base exp" value={count(row.expTotal.base)} testID={`away-${row.partyId}-base`} />
        <Tile label="Job exp" value={count(row.expTotal.job)} testID={`away-${row.partyId}-job`} />
        <Tile label="Kills" value={count(row.kills)} testID={`away-${row.partyId}-kills`} />
        {showZeny ? <Tile label="Zeny" value={zenyText(row.zenyEarned, row.zenySpent)} testID={`away-${row.partyId}-zeny`} /> : null}
      </View>
      {row.levels.map((level) => (
        <Text key={`${level.characterId}-${level.kind}-${level.from}`} kind="small">
          {level.text}
        </Text>
      ))}
      {row.homunculi.map((homunculus) => (
        <Text key={homunculus.characterId} kind="small">
          {homunculus.text}
        </Text>
      ))}
      {events.length > 0 ? <Text kind="small">{events.join(' · ')}</Text> : null}
      {row.alerts.map((alert, index) => (
        <Text key={index} kind="small" tone="bad">
          {alert.text}
        </Text>
      ))}
      {row.drops.length > 0 ? <Drops drops={allItems ? items : row.drops} /> : null}
      {items.length > row.drops.length ? (
        <Button label={allItems ? 'Fewer items' : `All items (${items.length} types)`} onPress={() => setAllItems(!allItems)} style={styles.more} />
      ) : null}
    </View>
  )
}

/**
 * Task 6.2, the Welcome back sheet: while time away is being worked out, what is left (it cannot be closed before);
 * then "Needs you" - held parties, failed restocks, finished job changes, points to spend - each with one action; then
 * one card per party. Continue closes it and lets the game run on. The Sheet does not slide under Reduce animations.
 */
export function AwaySummary() {
  const away = useGame((store) => store.away)
  const summary = useGame((store) => store.awaySummary)
  const router = useRouter()
  const confirm = useSendConfirm()
  // Bumped after Resume, so a lifted hold leaves the list.
  const [acted, setActed] = useState(0)
  const done = away?.done === true
  const rows = useMemo(
    () => (done && summary !== null ? awaySummaryRows(summary, gameStore.getState().state, gameStore.getState().data, mapPlaceName) : []),
    [done, summary]
  )
  const needs = useMemo(
    () => (done && summary !== null ? needsYou(summary, gameStore.getState().state, gameStore.getState().data) : []),
    [done, summary, acted]
  )
  if (away === null) return null
  const close = (): void => {
    if (gameStore.getState().away?.done === true) gameStore.getState().setAway(null)
  }
  const act = (need: NeedRow): void => {
    const { command, route } = need.action
    if (command?.kind === 'resumeParty') {
      const partyId = command.partyId
      const state = gameStore.getState().state
      const name = state.parties[partyId]?.name ?? partyId
      confirm.ask(`Resuming ${name}`, partiesFightRisk(state, [partyId]), () => {
        const error = dispatch(command)
        const party = gameStore.getState().state.parties[partyId]
        if (error !== null) showToast(error.message, 'bad')
        else if (party !== undefined) showToast(resumeText(party, mapPlaceName), 'good')
        setActed((n) => n + 1)
      })
      return
    }
    if (route !== undefined) {
      close()
      // The nonce is taken at the tap, not when the list was worked out.
      router.push(withTapNonce(route))
    }
  }
  return (
    <Sheet
      visible
      title="Welcome back"
      height="full"
      onRequestClose={close}
      testID="away-sheet"
      footer={<Button primary label="Continue" onPress={close} disabled={!done} testID="away-continue" />}
    >
      <Text>{welcomeLine(away, gameStore.getState().state)}</Text>
      {needs.length > 0 ? (
        <View testID="away-needs" style={styles.section}>
          <Text kind="heading">Needs you</Text>
          {needs.map((need, index) => (
            <Strip key={`${need.kind}-${index}`} tone={need.tone} text={need.text} actions={[{ label: need.action.label, onPress: () => act(need), testID: `away-need-${index}` }]} />
          ))}
        </View>
      ) : null}
      {done && summary !== null ? (
        rows.length === 0 ? (
          needs.length === 0 ? (
            <Text kind="small" tone="muted">
              No party gained anything.
            </Text>
          ) : null
        ) : (
          rows.map((row) => <PartyCard key={row.partyId} row={row} items={topDrops(summary.parties[row.partyId]?.drops ?? {}, gameStore.getState().data, Number.MAX_SAFE_INTEGER)} />)
        )
      ) : null}
      {confirm.popup}
    </Sheet>
  )
}

const styles = StyleSheet.create({
  section: { gap: spacing.md },
  card: { gap: spacing.md, padding: spacing.lg, borderRadius: radius.card, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.panel },
  flagged: { borderColor: colors.bad },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  tile: { flexGrow: 1, flexBasis: 64, paddingVertical: spacing.sm, paddingHorizontal: spacing.md, borderRadius: radius.card, backgroundColor: colors.ruleCard },
  drops: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  more: { alignSelf: 'flex-start' }
})
