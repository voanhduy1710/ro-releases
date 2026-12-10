import { useEffect, useRef, useState } from 'react'
import { ScrollView, View } from 'react-native'
import { Button } from '../../ui/Button.tsx'
import { Chip } from '../../ui/Chip.tsx'
import { TextField } from '../../ui/TextField.tsx'
import { spacing } from '../../ui/theme.ts'
import { FILTERS, INVENTORY_FILTERS, SORTS, nextSort, type StorageFilter, type StorageSort } from './storage-rows.ts'

/** Typing waits this long before the list is searched again (stage 4 Task 8: 50,000 pieces). */
export const SEARCH_DELAY_MS = 200

/** The category chips in order: Recent and All first (the carried inventory has neither, the shop has no Recent), then the types. */
export function categoryChips(page: 'items' | 'shop', inventory: boolean): readonly { key: StorageFilter; label: string }[] {
  if (inventory) return INVENTORY_FILTERS
  return [...(page === 'items' ? [{ key: 'recent' as const, label: 'Recent' }] : []), { key: 'all', label: 'All' }, ...FILTERS]
}

interface Props {
  page: 'items' | 'shop'
  inventory?: boolean
  /** Called `SEARCH_DELAY_MS` after the last key. */
  onQuery: (query: string) => void
  filter: StorageFilter
  onFilter: (filter: StorageFilter) => void
  sort: StorageSort
  onSort: (sort: StorageSort) => void
  /** The sort does not apply (Recent is ordered by drop time). */
  sortDisabled?: boolean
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
export function FilterBar({ page, inventory = false, onQuery, filter, onFilter, sort, onSort, sortDisabled = false, reversed, onReversed, onAutoSell, autoSellCount, onSellMany, sellingMany = false }: Props) {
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
            <Button label={`Sort: ${SORTS.find((entry) => entry.key === sort)?.label ?? ''}`} onPress={() => onSort(nextSort(sort))} disabled={sortDisabled} minWidth={100} testID="storage-sort" />
            <Button label={reversed ? '↑' : '↓'} onPress={() => onReversed(!reversed)} minWidth={44} testID="storage-direction" />
          </>
        ) : null}
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, marginBottom: spacing.md }} contentContainerStyle={{ flexDirection: 'row', gap: spacing.md }}>
        {categoryChips(page, inventory).map(({ key, label }) => (
          <Chip key={key} label={label} selected={key === filter} onPress={() => onFilter(key)} />
        ))}
      </ScrollView>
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
