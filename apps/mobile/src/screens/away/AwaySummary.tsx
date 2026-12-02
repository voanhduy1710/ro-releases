import { useMemo, useState } from 'react'
import { Button } from '../../ui/Button.tsx'
import { tuning } from '@ro-idle/game-core'
import { View } from 'react-native'
import { mapDisplayName } from '../../data/map-names.ts'
import { awayText, durationText } from '../../store/away.ts'
import { gameStore, useGame } from '../../store/use-game.ts'
import { Popup } from '../../ui/Popup.tsx'
import { Scroller } from '../../ui/Scroller.tsx'
import { Text } from '../../ui/Text.tsx'
import { colors } from '../../ui/theme.ts'
import { awayJobChangeLines, awaySummaryRows, topDrops, type AwayPartyRow, type AwayDropRow } from './summary-text.ts'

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

/** One party's block: its name, then the summary's lines; a party that was held or could not restock is drawn red. */
function PartyBlock({ row, first, items }: { row: AwayPartyRow; first: boolean; items: AwayDropRow[] }) {
  const [allItems, setAllItems] = useState(false)
  return (
    <View
      testID={`away-${row.partyId}`}
      style={{ paddingVertical: 6, borderTopWidth: first ? 0 : 1, borderTopColor: colors.line, ...(row.flagged && { borderLeftWidth: 3, borderLeftColor: colors.bad, paddingLeft: 6 }) }}
    >
      <Text kind="heading" tone={row.flagged ? 'bad' : 'normal'}>
        {row.name}
      </Text>
      {row.lines.map((line, index) => (
        <Text key={index} kind="small" tone={row.alerts.some((alert) => alert.text === line) ? 'bad' : 'normal'}>
          {line}
        </Text>
      ))}
      {row.zenyEarned === 0 && row.zenySpent === 0 ? <Text kind="small">Zeny: +0 / −0</Text> : null}
      {items.length > row.drops.length ? <Button label={allItems ? 'Hide item details' : `All items (${items.length} types)`} onPress={() => setAllItems(!allItems)} /> : null}
      {allItems ? items.map(item => <Text key={item.itemId} kind="small">{item.text}</Text>) : null}
    </View>
  )
}

/**
 * Stage 4 Task 7, "While you were away": shown while time away is being made up (it cannot be closed before that is
 * done), then the summary per party - exp, levels gained, the ten best drops, trips, deaths - with a hold in red.
 * Closing it lets the game run on.
 */
export function AwaySummary() {
  const away = useGame((store) => store.away)
  const summary = useGame((store) => store.awaySummary)
  const bank = useGame((store) => store.state.account.timeBank?.balanceMs ?? 0)
  const done = away?.done === true
  const rows = useMemo(
    () => (done && summary !== null ? awaySummaryRows(summary, gameStore.getState().state, gameStore.getState().data, mapDisplayName) : []),
    [done, summary]
  )
  const jobChanges = useMemo(
    () => (done && summary !== null ? awayJobChangeLines(summary, gameStore.getState().state, gameStore.getState().data) : []),
    [done, summary]
  )
  if (away === null) return null
  const close = (): void => {
    if (away.done) gameStore.getState().setAway(null)
  }
  const busy = rows
  return (
    <Popup visible title="While you were away" onRequestClose={close} buttons={[{ label: 'OK', onPress: close, disabled: !away.done }]}>
      <Text>{awayText(away)}</Text>
      <Text kind="small">{away.kind === 'bank' ? 'Bank balance' : 'Welcome back · bank balance'}: {durationText(bank)}{tuning.offlineBank.enabled ? '' : ' · bank off'}</Text>
      {done && summary !== null ? (
        <Scroller style={{ flexGrow: 0, flexShrink: 1, flexBasis: 'auto', maxHeight: 380, marginTop: 6 }}>
          {jobChanges.length > 0 ? (
            <View testID="away-job-changes" style={{ paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: colors.line }}>
              <Text kind="heading">Done while you were away</Text>
              {jobChanges.map((line, index) => (
                <Text key={index} kind="small">
                  {line}
                </Text>
              ))}
              <Text kind="small" tone="muted">
                Put them back into a party on the Party tab.
              </Text>
            </View>
          ) : null}
          {busy.length === 0 && jobChanges.length === 0 ? (
            <Text kind="small" tone="muted">
              No party gained anything.
            </Text>
          ) : (
            busy.map((row, index) => <PartyBlock key={row.partyId} row={row} first={index === 0} items={topDrops(summary.parties[row.partyId]?.drops ?? {}, gameStore.getState().data, Number.MAX_SAFE_INTEGER)} />)
          )}
        </Scroller>
      ) : null}
    </Popup>
  )
}
