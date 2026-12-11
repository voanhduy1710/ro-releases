import type { Command, StorageRow as CoreStorageRow } from '@ro-idle/game-core'
import { useMemo, useState } from 'react'
import { View } from 'react-native'
import { getGameData } from '../../data/game-data.ts'
import { dispatch, gameStore, useGame } from '../../store/use-game.ts'
import { Button } from '../../ui/Button.tsx'
import { Popup } from '../../ui/Popup.tsx'
import { Text } from '../../ui/Text.tsx'
import { TextField } from '../../ui/TextField.tsx'
import { showToast } from '../../ui/toast-store.ts'
import { colors, spacing } from '../../ui/theme.ts'
import { CHANGED_TEXT, jobWarning, parseMaxEach, pickKeys, planText, sellManyCommand, sellPlan } from './bulk-sell.ts'
import { namesKey, parseNames, rowByKeyWith, rowsOf, wornPieceIds, zeny, type StorageRow } from './storage-rows.ts'
import { STORAGE_REFRESH_MS, useThrottled } from './throttle.ts'

const data = getGameData()
const items = (n: number): string => `${n.toLocaleString('en-US')} ${n === 1 ? 'item' : 'items'}`

/** The selection bar's height (Task 5.3): one row under the list, above the tab bar. */
export const SELL_BAR_HEIGHT = 64

interface ToolsProps {
  /** Everything the filter and search show now (every page), for "Select all". */
  results: readonly CoreStorageRow[]
  selected: ReadonlySet<string>
  onSelected: (keys: ReadonlySet<string>, fullKeys?: readonly string[]) => void
  refinedOrCarded: boolean
  onRefinedOrCarded: (on: boolean) => void
  onDone: () => void
}

/**
 * The picking tools over the Items list while "Sell many" is on: select everything shown (optionally up to a price
 * each), clear, the extra tick for refined or carded gear, and Done. Tapping a row picks it; the count, the total and
 * Sell are in `SellManyBar` under the list.
 */
export function SellManyTools({ results, selected, onSelected, refinedOrCarded, onRefinedOrCarded, onDone }: ToolsProps) {
  const [maxText, setMaxText] = useState('')
  const maxEach = parseMaxEach(maxText)
  const selectAll = (): void => {
    if (maxEach === undefined) return
    const rows = rowsOf(results, gameStore.getState().state, data)
    const fullKeys = pickKeys(rows, maxEach, refinedOrCarded)
    onSelected(new Set([...selected, ...fullKeys]), fullKeys)
  }
  const gearPicked = [...selected].some((key) => key.startsWith('p:'))
  return (
    <View style={{ gap: spacing.sm, marginBottom: spacing.sm }} testID="sell-many-tools">
      <View style={{ flexDirection: 'row', gap: spacing.md, alignItems: 'center' }}>
        <View style={{ flex: 1 }}>
          <TextField value={maxText} onChangeText={setMaxText} placeholder="Up to … z each (any)" invalid={maxEach === undefined} accessibilityLabel="Up to zeny each" testID="sell-max-each" />
        </View>
        <Button label={`Select all ${results.length.toLocaleString('en-US')}`} onPress={selectAll} disabled={maxEach === undefined || results.length === 0} minWidth={110} testID="sell-select-all" />
        <Button label="Clear" onPress={() => onSelected(new Set())} disabled={selected.size === 0} minWidth={60} testID="sell-clear" />
      </View>
      <View style={{ flexDirection: 'row', gap: spacing.md, alignItems: 'center' }}>
        <Button
          label={`${refinedOrCarded ? '☑' : '☐'} Refined / carded too`}
          selected={refinedOrCarded}
          onPress={() => onRefinedOrCarded(!refinedOrCarded)}
          style={{ flex: 1 }}
          testID="sell-special"
        />
        <Button label="Done" onPress={onDone} minWidth={60} testID="sell-done" />
      </View>
      {gearPicked ? <Text kind="small" tone="muted">Gear stays shared; equip it from Character. Only stacks can be carried.</Text> : null}
    </View>
  )
}

interface BarProps {
  /** False while another tab is in front: the bar then reads nothing and does not re-render. */
  focused: boolean
  selected: ReadonlySet<string>
  onSelected: (keys: ReadonlySet<string>) => void
  refinedOrCarded: boolean
  quantities?: Readonly<Record<string, number>>
  /** What Sell loot keeps for job changes (the screen's `jobKeep`): a sale that cuts into it gets a warning line. */
  keep: ReadonlyMap<number, number>
  /** Supplies the game takes from storage (the screen's `supplyKeep`): selling any gets a warning line. */
  supplies: ReadonlySet<number>
}

/**
 * The bottom selection bar while "Sell many" is on (Task 5.3): 64 dp under the list, so the list stays on screen and
 * scrolls. The count and total of what is picked, Move (stacks to a character) and Sell. One confirm, then one
 * `sellMany` (all or nothing). Worn gear is never picked or sold.
 */
export function SellManyBar({ focused, selected, onSelected, refinedOrCarded, quantities = {}, keep, supplies }: BarProps) {
  const [confirm, setConfirm] = useState(false)
  const [confirmed, setConfirmed] = useState<{ command: Command; items: number; zeny: number; text: string; warning: string | null } | null>(null)
  const [moving, setMoving] = useState(false)
  const [moveStacks, setMoveStacks] = useState<{ itemId: number; amount: number }[]>([])
  const [target, setTarget] = useState<string | null>(null)
  // Only the names (for Move), not the characters, which change on every combat tick (fix F5).
  const names = useGame((store) => (focused ? namesKey(store.state) : null))
  const shownNames = useThrottled(names, STORAGE_REFRESH_MS, focused)
  const characters = useMemo(() => parseNames(shownNames ?? ''), [shownNames])
  // The storage and the worn pieces pass the screen's gate: at most once per STORAGE_REFRESH_MS, nothing while hidden.
  const storageNow = useGame((store) => (focused ? store.state.account.storage : null))
  const storage = useThrottled(storageNow, STORAGE_REFRESH_MS, focused)
  const wornNow = useGame((store) => (focused ? wornPieceIds(store.state).join(',') : null))
  const worn = useThrottled(wornNow, STORAGE_REFRESH_MS, focused)
  // The selected rows as the storage has them (a stack that grew sells all it holds; a sold piece drops out). The
  // worn ids are gathered once for all the keys, not once per piece.
  const selectedRows = useMemo(() => {
    const state = gameStore.getState().state
    const wornIds = new Set(wornPieceIds(state))
    const rows: StorageRow[] = []
    for (const key of selected) {
      const row = rowByKeyWith(state, data, key, wornIds)
      if (row !== null) rows.push(row)
    }
    return rows
  }, [selected, storage, worn])
  const plan = useMemo(() => sellPlan(selectedRows, selected, refinedOrCarded, quantities), [selectedRows, selected, refinedOrCarded, quantities])
  const command = sellManyCommand(plan, refinedOrCarded)

  const sell = (): void => {
    setConfirm(false)
    if (confirmed === null) return
    if (confirmed.command.kind === 'sellMany') {
      const current = gameStore.getState().state
      const wornIds = new Set(wornPieceIds(current))
      const nowTotal = confirmed.command.stacks.reduce((sum, stack) => sum + (rowByKeyWith(current, data, `s:${stack.itemId}`, wornIds)?.sellEach ?? 0) * stack.amount, 0)
        + confirmed.command.pieceIds.reduce((sum, id) => sum + (rowByKeyWith(current, data, `p:${id}`, wornIds)?.sellEach ?? 0), 0)
      if (nowTotal !== confirmed.zeny) {
        showToast(CHANGED_TEXT, 'bad')
        return
      }
    }
    const before = gameStore.getState().state.account.zeny
    const error = dispatch(confirmed.command)
    if (error !== null) {
      showToast(error.message, 'bad')
      return
    }
    showToast(`Sold ${items(confirmed.items)} for ${zeny(gameStore.getState().state.account.zeny - before)}`, 'good')
    onSelected(new Set())
  }
  const stacksOnly = selectedRows.length > 0 && selectedRows.every((row) => row.pieceId === undefined)

  return (
    <View
      testID="sell-many-bar"
      style={{
        height: SELL_BAR_HEIGHT, flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.md,
        backgroundColor: colors.panel, borderTopWidth: 1, borderColor: colors.panelBorder
      }}
    >
      <View style={{ flex: 1 }} testID="sell-many-summary">
        <Text kind="label" numberOfLines={1}>{command === null ? 'Tap items to pick them' : `${items(plan.items)} · ${zeny(plan.zeny)}`}</Text>
      </View>
      <Button label="Move to…" disabled={!stacksOnly || characters.length === 0} minWidth={72} accessibilityHint="Move the selected stacks to a character" onPress={() => {
        setMoveStacks(selectedRows.filter((row) => row.pieceId === undefined).map((row) => ({ itemId: row.itemId, amount: Math.min(quantities[row.key] ?? row.amount, row.amount) })))
        setTarget(characters[0]?.id ?? null)
        setMoving(true)
      }} testID="move-many" />
      <Button
        label="Sell"
        primary
        minWidth={72}
        onPress={() => { if (command !== null) { setConfirmed({ command, items: plan.items, zeny: plan.zeny, text: planText(plan), warning: jobWarning(selectedRows, keep, supplies, quantities) }); setConfirm(true) } }}
        disabled={command === null}
        testID="sell-many"
      />
      <Popup
        visible={confirm}
        title="Sell these items?"
        onRequestClose={() => setConfirm(false)}
        buttons={[
          { label: 'Cancel', onPress: () => setConfirm(false) },
          { label: `Sell for ${zeny(confirmed?.zeny ?? plan.zeny)}`, onPress: sell, disabled: confirmed === null }
        ]}
      >
        <View testID="sell-confirm-text">
          <Text>{confirmed?.text ?? planText(plan)}</Text>
        </View>
        {confirmed?.warning != null ? (
          <View testID="sell-job-warning">
            <Text kind="small" tone="bad">{confirmed.warning}</Text>
          </View>
        ) : null}
        {refinedOrCarded && plan.pieceIds.length > 0 ? (
          <Text kind="small" tone="bad">
            Refined and carded gear sells for its base price only: the refine and the cards are lost.
          </Text>
        ) : null}
      </Popup>
      <Popup visible={moving} title="Move selected stacks?" onRequestClose={() => setMoving(false)} buttons={[
        { label: 'Cancel', onPress: () => setMoving(false) },
        { label: 'Move', disabled: target === null || selectedRows.length === 0, onPress: () => {
          if (target === null) return
          const stacks = moveStacks
          const error = dispatch({ kind: 'carryMany', characterId: target, stacks })
          setMoving(false)
          if (error !== null) return showToast(error.message, 'bad')
          showToast(`Moved ${stacks.reduce((sum, stack) => sum + stack.amount, 0).toLocaleString('en-US')} items`, 'good')
          onSelected(new Set())
        } }
      ]}>
        <Text>Move {moveStacks.reduce((sum, row) => sum + row.amount, 0)} items from shared storage. Weight and item restrictions apply to the whole move.</Text>
        {characters.map((character) => <Button key={character.id} label={character.name} selected={target === character.id} onPress={() => setTarget(character.id)} />)}
      </Popup>
    </View>
  )
}
