import type { Command, StorageRow as CoreStorageRow } from '@ro-idle/game-core'
import { useMemo, useState } from 'react'
import { View } from 'react-native'
import { getGameData } from '../../data/game-data.ts'
import { dispatch, gameStore, useGame } from '../../store/use-game.ts'
import { Button } from '../../ui/Button.tsx'
import { Popup } from '../../ui/Popup.tsx'
import { Text } from '../../ui/Text.tsx'
import { TextField } from '../../ui/TextField.tsx'
import { parseMaxEach, pickKeys, planText, sellManyCommand, sellPlan } from './bulk-sell.ts'
import { rowByKey, rowsOf, type StorageRow } from './storage-rows.ts'

const data = getGameData()
const zeny = (amount: number): string => `${amount.toLocaleString('en-US')}z`
const items = (n: number): string => `${n.toLocaleString('en-US')} ${n === 1 ? 'item' : 'items'}`

interface Props {
  /** Everything the filter and search show now (every page), for "Select all". */
  results: readonly CoreStorageRow[]
  selected: ReadonlySet<string>
  onSelected: (keys: ReadonlySet<string>, fullKeys?: readonly string[]) => void
  refinedOrCarded: boolean
  onRefinedOrCarded: (on: boolean) => void
  onDone: () => void
  quantities?: Readonly<Record<string, number>>
}

/**
 * The bar over the Items list while "Sell many" is on: select everything shown (optionally up to a price each),
 * clear, the extra tick for refined or carded gear, and one Sell button with the total. Tapping a row picks it.
 * One confirm, then one `sellMany` (all or nothing). Worn gear is never picked or sold.
 */
export function SellManyBar({ results, selected, onSelected, refinedOrCarded, onRefinedOrCarded, onDone, quantities = {} }: Props) {
  const [maxText, setMaxText] = useState('')
  const [confirm, setConfirm] = useState(false)
  const [confirmed, setConfirmed] = useState<{ command: Command; items: number; zeny: number; text: string } | null>(null)
  const [moving, setMoving] = useState(false)
  const [moveStacks, setMoveStacks] = useState<{ itemId: number; amount: number }[]>([])
  const [target, setTarget] = useState<string | null>(null)
  const characters = useGame((store) => store.state.characters)
  const [note, setNote] = useState<{ text: string; good: boolean } | null>(null)
  const maxEach = parseMaxEach(maxText)
  // The selected rows as the storage has them now (a stack that grew sells all it holds; a sold piece drops out).
  const storage = useGame((store) => store.state.account.storage)
  const selectedRows = useMemo(() => {
    const state = gameStore.getState().state
    const rows: StorageRow[] = []
    for (const key of selected) {
      const row = rowByKey(state, data, key)
      if (row !== null) rows.push(row)
    }
    return rows
  }, [selected, storage, characters])
  const plan = useMemo(() => sellPlan(selectedRows, selected, refinedOrCarded, quantities), [selectedRows, selected, refinedOrCarded, quantities])
  const command = sellManyCommand(plan, refinedOrCarded)

  const selectAll = (): void => {
    if (maxEach === undefined) return
    const rows = rowsOf(results, gameStore.getState().state, data)
    const fullKeys = pickKeys(rows, maxEach, refinedOrCarded)
    onSelected(new Set([...selected, ...fullKeys]), fullKeys)
    setNote(null)
  }
  const sell = (): void => {
    setConfirm(false)
    if (confirmed === null) return
    if (confirmed.command.kind === 'sellMany') {
      const current = gameStore.getState().state
      const nowTotal = confirmed.command.stacks.reduce((sum, stack) => sum + (rowByKey(current, data, `s:${stack.itemId}`)?.sellEach ?? 0) * stack.amount, 0)
        + confirmed.command.pieceIds.reduce((sum, id) => sum + (rowByKey(current, data, `p:${id}`)?.sellEach ?? 0), 0)
      if (nowTotal !== confirmed.zeny) {
        setNote({ text: 'The items or prices changed. Review the selection and confirm again.', good: false })
        return
      }
    }
    const before = gameStore.getState().state.account.zeny
    const error = dispatch(confirmed.command)
    if (error !== null) {
      setNote({ text: error.message, good: false })
      return
    }
    const got = gameStore.getState().state.account.zeny - before
    setNote({ text: `Sold ${items(confirmed.items)} for ${zeny(got)}.`, good: true })
    onSelected(new Set())
  }

  return (
    <View style={{ gap: 4, marginBottom: 4 }} testID="sell-many-bar">
      <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
        <View style={{ flex: 1 }}>
          <TextField value={maxText} onChangeText={setMaxText} placeholder="Up to … z each (any)" invalid={maxEach === undefined} accessibilityLabel="Up to zeny each" testID="sell-max-each" />
        </View>
        <Button label={`Select all ${results.length.toLocaleString('en-US')}`} onPress={selectAll} disabled={maxEach === undefined || results.length === 0} minWidth={110} testID="sell-select-all" />
        <Button label="Clear" onPress={() => onSelected(new Set())} disabled={selected.size === 0} minWidth={60} testID="sell-clear" />
      </View>
      <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
        <Button
          label={`${refinedOrCarded ? '☑' : '☐'} Refined / carded too`}
          selected={refinedOrCarded}
          onPress={() => onRefinedOrCarded(!refinedOrCarded)}
          style={{ flex: 1 }}
          testID="sell-special"
        />
        <Button label="Done" onPress={onDone} minWidth={60} testID="sell-done" />
      </View>
      <Button
        label={command === null ? 'Tap items to pick them' : `Sell ${items(plan.items)} · ${zeny(plan.zeny)}`}
        onPress={() => { if (command !== null) { setConfirmed({ command, items: plan.items, zeny: plan.zeny, text: planText(plan) }); setConfirm(true) } }}
        disabled={command === null}
        testID="sell-many"
      />
      <Button label="Move stacks to character" disabled={selectedRows.length === 0 || selectedRows.some((row) => row.pieceId !== undefined) || Object.keys(characters).length === 0} onPress={() => {
        setMoveStacks(selectedRows.filter((row) => row.pieceId === undefined).map((row) => ({ itemId: row.itemId, amount: Math.min(quantities[row.key] ?? row.amount, row.amount) })))
        setTarget(Object.keys(characters)[0] ?? null)
        setMoving(true)
      }} testID="move-many" />
      {selectedRows.some((row) => row.pieceId !== undefined) ? <Text kind="small" tone="muted">Gear stays shared; equip it from Character. Only stacks can be carried.</Text> : null}
      {note !== null ? (
        <View testID="sell-note">
          <Text kind="small" tone={note.good ? 'good' : 'bad'}>
            {note.text}
          </Text>
        </View>
      ) : null}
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
          setNote(error === null ? { text: `Moved ${stacks.reduce((sum, stack) => sum + stack.amount, 0)} items.`, good: true } : { text: error.message, good: false })
          if (error === null) onSelected(new Set())
        } }
      ]}>
        <Text>Move {moveStacks.reduce((sum, row) => sum + row.amount, 0)} items from shared storage. Weight and item restrictions apply to the whole move.</Text>
        {Object.values(characters).map((character) => <Button key={character.id} label={character.name} selected={target === character.id} onPress={() => setTarget(character.id)} />)}
      </Popup>
    </View>
  )
}
