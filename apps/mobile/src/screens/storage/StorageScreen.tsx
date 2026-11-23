import { useCallback, useEffect, useMemo, useState } from 'react'
import { FlatList, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { getGameData } from '../../data/game-data.ts'
import { gameStore, useGame } from '../../store/use-game.ts'
import { Tabs } from '../../ui/Tabs.tsx'
import { Text } from '../../ui/Text.tsx'
import { colors } from '../../ui/theme.ts'
import { ruleCandidates } from './auto-sell-draft.ts'
import { AutoSellRules } from './AutoSellRules.tsx'
import { FilterBar } from './FilterBar.tsx'
import { ItemPopup } from './ItemPopup.tsx'
import { PieceDetail } from './PieceDetail.tsx'
import { ROW_HEIGHT, StorageRowItem } from './StorageRowItem.tsx'
import {
  FILTERS,
  allRows,
  shopRows,
  storageRows,
  wornPieceIds,
  type StorageFilter,
  type StorageRow,
  type StorageSort
} from './storage-rows.ts'

const data = getGameData()
const zenyText = (amount: number): string => `${amount.toLocaleString('en-US')}z`
const pages = [
  { key: 'items', label: 'Items' },
  { key: 'shop', label: 'Shop' }
]

/** A row the list draws: from the Items tab or the Shop tab, in the one shape the row component takes. */
interface Line {
  key: string
  itemId: number
  name: string
  subtitle: string
  right: string
}

/**
 * The Storage tab: the purse, then two pages. Items lists the shared storage (search, filter tabs, sort, one row
 * per stack and per piece of equipment); Shop lists everything an NPC sells. A tap opens the item with its actions;
 * a piece of equipment opens its own page (refine, cards, who wears it). Stage 4 Task 8 adds the filter bar (search
 * waits 200 ms, sort direction) and the auto-sell rules. `onOpenRoute` opens another screen (Refine, Cards).
 */
export function StorageScreen({ onOpenRoute }: { onOpenRoute?: (route: string) => void } = {}) {
  const insets = useSafeAreaInsets()
  const zeny = useGame((store) => store.state.account.zeny)
  const storage = useGame((store) => store.state.account.storage)
  const worn = useGame((store) => wornPieceIds(store.state).join(','))
  // Discount/Overcharge can change while Storage stays mounted under another tab.
  const pricing = useGame((store) => Object.values(store.state.characters).map((character) => JSON.stringify(character.skills)).join('|'))
  const [page, setPage] = useState('items')
  const [filter, setFilter] = useState<StorageFilter>('all')
  const [sort, setSort] = useState<StorageSort>('name')
  const [reversed, setReversed] = useState(false)
  const [query, setQuery] = useState('')
  const [pickedKey, setPickedKey] = useState<string | null>(null)
  const [autoSell, setAutoSell] = useState(false)
  const ruleCount = useGame((store) => store.state.account.autoSellRules.length)

  // Worked out again only when the storage or the worn pieces change, not on every frame of the game.
  const everything = useMemo(() => allRows(gameStore.getState().state, data), [storage, worn, pricing])
  const itemRows = useMemo(() => storageRows(everything, { filter, sort, query, reversed }), [everything, filter, sort, query, reversed])
  const candidates = useMemo(() => (autoSell ? ruleCandidates(itemRows) : []), [autoSell, itemRows])
  const buyRows = useMemo(() => (page === 'shop' ? shopRows(gameStore.getState().state, data, { filter, query }) : []), [page, filter, query, zeny, pricing])
  const lines: Line[] = useMemo(
    () =>
      page === 'items'
        ? itemRows.map((row) => ({ key: row.key, itemId: row.itemId, name: row.name, subtitle: row.subtitle, right: row.pieceId === undefined ? `×${row.amount.toLocaleString('en-US')}` : '' }))
        : buyRows.map((row) => ({ key: row.key, itemId: row.itemId, name: row.name, subtitle: row.subtitle, right: zenyText(row.price) })),
    [page, itemRows, buyRows]
  )

  const open = useCallback((key: string) => setPickedKey(key), [])
  const pickedLine = pickedKey === null ? undefined : lines.find((line) => line.key === pickedKey)
  const pickedRow: StorageRow | null = pickedKey === null ? null : (itemRows.find((row) => row.key === pickedKey) ?? null)
  // Selling the last of a stack removes its row: the popup closes with it.
  useEffect(() => {
    if (pickedKey !== null && pickedLine === undefined) setPickedKey(null)
  }, [pickedKey, pickedLine])

  return (
    <View style={{ flex: 1, backgroundColor: colors.screen.b, paddingTop: insets.top + 4, paddingHorizontal: 12 }}>
      <Tabs
        tabs={pages}
        activeKey={page}
        onSelect={(key) => {
          setPage(key)
          setPickedKey(null)
        }}
      />
      <Text kind="heading" style={{ marginBottom: 6 }}>
        Zeny: {zenyText(zeny)}
      </Text>
      <FilterBar
        page={page === 'shop' ? 'shop' : 'items'}
        onQuery={setQuery}
        filter={filter}
        onFilter={setFilter}
        sort={sort}
        onSort={setSort}
        reversed={reversed}
        onReversed={setReversed}
        onAutoSell={() => setAutoSell(true)}
        autoSellCount={ruleCount}
      />
      <FlatList
        style={{ flex: 1, backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.panelBorder, borderRadius: 10 }}
        data={lines}
        keyExtractor={(line) => line.key}
        renderItem={({ item }) => (
          <StorageRowItem rowKey={item.key} itemId={item.itemId} name={item.name} subtitle={item.subtitle} right={item.right} onPress={open} />
        )}
        getItemLayout={(_, index) => ({ length: ROW_HEIGHT, offset: ROW_HEIGHT * index, index })}
        initialNumToRender={14}
        maxToRenderPerBatch={14}
        windowSize={9}
        removeClippedSubviews
        ListEmptyComponent={
          <View style={{ padding: 16 }}>
            <Text tone="muted">{page === 'items' ? 'Nothing here. Items the party finds are kept in storage.' : 'No item matches.'}</Text>
          </View>
        }
      />
      {pickedLine !== undefined && pickedRow !== null && pickedRow.pieceId !== undefined ? (
        <PieceDetail row={{ ...pickedRow, pieceId: pickedRow.pieceId }} onClose={() => setPickedKey(null)} {...(onOpenRoute !== undefined && { onOpenRoute })} />
      ) : pickedLine !== undefined ? (
        <ItemPopup itemId={pickedLine.itemId} row={pickedRow} onClose={() => setPickedKey(null)} />
      ) : null}
      <AutoSellRules visible={autoSell} onClose={() => setAutoSell(false)} candidates={candidates} filterLabel={FILTERS.find((entry) => entry.key === filter)?.label ?? 'All'} />
    </View>
  )
}
