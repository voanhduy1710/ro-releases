import { useEffect, useRef, useState } from 'react'
import { View } from 'react-native'
import { Button } from '../../ui/Button.tsx'
import { Tabs } from '../../ui/Tabs.tsx'
import { TextField } from '../../ui/TextField.tsx'
import { FILTERS, INVENTORY_FILTERS, SORTS, nextSort, type StorageFilter, type StorageSort } from './storage-rows.ts'

/** Typing waits this long before the list is searched again (stage 4 Task 8: 50,000 pieces). */
export const SEARCH_DELAY_MS = 200

interface Props {
  page: 'items' | 'shop'
  inventory?: boolean
  /** Called `SEARCH_DELAY_MS` after the last key. */
  onQuery: (query: string) => void
  filter: StorageFilter
  onFilter: (filter: StorageFilter) => void
  sort: StorageSort
  onSort: (sort: StorageSort) => void
  reversed: boolean
  onReversed: (reversed: boolean) => void
  /** Opens the auto-sell rules (Items page only). */
  onAutoSell: () => void
  autoSellCount: number
  /** Turns "Sell many" (pick rows, sell them at once) on or off (Items page only); left out: no button. */
  onSellMany?: () => void
  sellingMany?: boolean
}

/**
 * Stage 4 Task 8: the bar above the storage list - search (names and card names, waiting 200 ms after typing), the
 * sort and its direction, the type filter, and the way to the auto-sell rules.
 */
export function FilterBar({ page, inventory = false, onQuery, filter, onFilter, sort, onSort, reversed, onReversed, onAutoSell, autoSellCount, onSellMany, sellingMany = false }: Props) {
  const [text, setText] = useState('')
  const sent = useRef('')
  useEffect(() => {
    if (text === sent.current) return undefined
    const timer = setTimeout(() => {
      sent.current = text
      onQuery(text)
    }, SEARCH_DELAY_MS)
    return () => clearTimeout(timer)
  }, [text, onQuery])
  return (
    <View>
      <View style={{ flexDirection: 'row', gap: 6, marginBottom: 4 }}>
        <View style={{ flex: 1, minWidth: 80, justifyContent: 'center' }}>
          <TextField compact value={text} onChangeText={setText} placeholder={page === 'items' ? 'Search items or cards' : 'Search the shop'} accessibilityLabel="Search items" testID="storage-search" />
        </View>
        {page === 'items' ? (
          <>
            <Button label={`Sort: ${SORTS.find((entry) => entry.key === sort)?.label ?? ''}`} onPress={() => onSort(nextSort(sort))} minWidth={100} testID="storage-sort" />
            <Button label={reversed ? '↑' : '↓'} onPress={() => onReversed(!reversed)} minWidth={44} testID="storage-direction" />
          </>
        ) : null}
      </View>
      <Tabs tabs={(inventory ? INVENTORY_FILTERS : FILTERS).map(({ key, label }) => ({ key, label }))} activeKey={filter} onSelect={(key) => onFilter(key as StorageFilter)} />
      {page === 'items' ? (
        <View style={{ flexDirection: 'row', gap: 6, marginBottom: 4 }}>
          {!sellingMany ? <Button label={`Auto-sell rules (${autoSellCount})`} onPress={onAutoSell} style={{ flex: 1 }} testID="open-auto-sell" /> : null}
          {onSellMany !== undefined ? (
            <Button label="Sell many" selected={sellingMany} onPress={onSellMany} style={{ flex: 1 }} testID="open-sell-many" />
          ) : null}
        </View>
      ) : null}
    </View>
  )
}
