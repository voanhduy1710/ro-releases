import { queryStorage, type StorageRow as CoreStorageRow } from '@ro-idle/game-core'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { FlatList, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { getGameData } from '../../data/game-data.ts'
import { gameStore, useGame } from '../../store/use-game.ts'
import { Button } from '../../ui/Button.tsx'
import { Tabs } from '../../ui/Tabs.tsx'
import { Text } from '../../ui/Text.tsx'
import { colors } from '../../ui/theme.ts'
import { stackRuleCandidates } from './auto-sell-draft.ts'
import { AutoSellRules } from './AutoSellRules.tsx'
import { FilterBar } from './FilterBar.tsx'
import { ItemPopup } from './ItemPopup.tsx'
import { PieceDetail } from './PieceDetail.tsx'
import { SellManyBar } from './SellManyBar.tsx'
import { ROW_HEIGHT, StorageRowItem } from './StorageRowItem.tsx'
import { FILTERS, presenceOf, priceLevels, queryOf, rowByKey, rowsOf, shopRows, wornPieceIds, type StorageFilter, type StorageRow, type StorageSort } from './storage-rows.ts'
import { useThrottled } from './throttle.ts'

const data = getGameData()
const zenyText = (amount: number): string => `${amount.toLocaleString('en-US')}z`
const pages = [
  { key: 'items', label: 'Items' },
  { key: 'shop', label: 'Shop' }
]

/** Rows the Items list shows at first, and how many more each "Show more" adds. */
export const STORAGE_PAGE_SIZE = 50

/** While drops come in, the Items list is worked out again at most this often. A filter, sort or search is at once. */
export const STORAGE_REFRESH_MS = 1_000

/** A row the list draws: from the Items tab or the Shop tab, in the one shape the row component takes. */
interface Line {
  key: string
  itemId: number
  name: string
  subtitle: string
  right: string
}

interface Props {
  /** Opens another screen (Refine, Cards); the route file passes the router in. */
  onOpenRoute?: (route: string) => void
  /** False while another tab is in front: drops then do not redo the list; coming back shows the storage at once. */
  focused?: boolean
}

/**
 * The Storage tab: the purse, then two pages. Items lists the shared storage (search, filter tabs, sort, one row
 * per stack and per piece of equipment); Shop lists everything an NPC sells. A tap opens the item with its actions;
 * a piece of equipment opens its own page (refine, cards, who wears it). Stage 4 Task 8 adds the filter bar (search
 * waits 200 ms, sort direction) and the auto-sell rules. `onOpenRoute` opens another screen (Refine, Cards).
 *
 * The Items list asks game-core's `queryStorage` (built for 50,000 pieces and more) and draws `STORAGE_PAGE_SIZE`
 * rows at a time; only the rows shown get a price and a display name. Drops redo the query at most once per
 * `STORAGE_REFRESH_MS`, and not at all while the tab is hidden.
 */
export function StorageScreen({ onOpenRoute, focused = true }: Props = {}) {
  const insets = useSafeAreaInsets()
  const zeny = useGame((store) => store.state.account.zeny)
  // Storage, worn pieces and price skills all pass one gate: at most once per STORAGE_REFRESH_MS, nothing while the tab
  // is hidden (the selectors then return a constant, so the hidden screen does not even re-render on a drop).
  const storageNow = useGame((store) => (focused ? store.state.account.storage : null))
  const storage = useThrottled(storageNow, STORAGE_REFRESH_MS, focused)
  const wornNow = useGame((store) => (focused ? wornPieceIds(store.state).join(',') : ''))
  const worn = useThrottled(wornNow, STORAGE_REFRESH_MS, focused)
  // Discount/Overcharge can change while Storage stays mounted under another tab.
  const pricingNow = useGame((store) => (focused ? priceLevels(store.state) : ''))
  const pricing = useThrottled(pricingNow, STORAGE_REFRESH_MS, focused)
  const [page, setPage] = useState('items')
  const [filter, setFilter] = useState<StorageFilter>('all')
  const [sort, setSort] = useState<StorageSort>('name')
  const [reversed, setReversed] = useState(false)
  const [query, setQuery] = useState('')
  const [pickedKey, setPickedKey] = useState<string | null>(null)
  const [autoSell, setAutoSell] = useState(false)
  // "Sell many": while on, a tap picks a row instead of opening it; one confirm sells every picked row.
  const [sellingMany, setSellingMany] = useState(false)
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set())
  const [refinedOrCarded, setRefinedOrCarded] = useState(false)
  const ruleCount = useGame((store) => store.state.account.autoSellRules.length)

  // The page count starts again at one page whenever what is asked changes.
  const viewKey = `${page}|${filter}|${sort}|${reversed}|${query}`
  const [paging, setPaging] = useState({ viewKey, shown: STORAGE_PAGE_SIZE })
  const shown = paging.viewKey === viewKey ? paging.shown : STORAGE_PAGE_SIZE

  // The whole answer, as light game-core rows. Redone when the (throttled) storage, the worn pieces or the question
  // changes; it always reads the storage as it is now, so a new filter never shows an old storage. The last answer is
  // kept with the storage and worn pieces it was worked out from: a refresh tick that brings nothing newer (the
  // filter change already read it) costs nothing.
  const last = useRef<{ storage: unknown; worn: string; ask: string; results: CoreStorageRow[] } | null>(null)
  const results = useMemo(() => {
    if (page !== 'items') return []
    const now = gameStore.getState().state
    const ask = `${filter}|${sort}|${reversed}|${query}`
    const nowWorn = wornPieceIds(now).join(',')
    const kept = last.current
    if (kept !== null && kept.storage === now.account.storage && kept.worn === nowWorn && kept.ask === ask) return kept.results
    const fresh = queryStorage(now.account.storage, data, queryOf({ filter, sort, query, reversed }), now.characters)
    last.current = { storage: now.account.storage, worn: nowWorn, ask, results: fresh }
    return fresh
  }, [page, storage, worn, filter, sort, query, reversed])
  const onShow = useMemo(() => results.slice(0, shown), [results, shown])
  // A stack sold out or a piece gone leaves the rows on show at once; amounts wait for the next refresh.
  const present = useGame((store) => (focused ? presenceOf(onShow, store.state.account.storage) : ''))
  const itemRows = useMemo(() => rowsOf(onShow, gameStore.getState().state, data), [onShow, present, pricing])
  const candidates = useMemo(() => (autoSell ? stackRuleCandidates(results, data) : []), [autoSell, results])
  const buyRows = useMemo(() => (page === 'shop' ? shopRows(gameStore.getState().state, data, { filter, query }) : []), [page, filter, query, zeny, pricing])
  const lines: Line[] = useMemo(
    () =>
      page === 'items'
        ? itemRows.map((row) => {
            const amount = row.pieceId === undefined ? `×${row.amount.toLocaleString('en-US')}` : ''
            // While "Sell many" is on, each row shows whether it is picked.
            const right = sellingMany ? `${selected.has(row.key) ? '☑' : '☐'} ${amount}`.trim() : amount
            return { key: row.key, itemId: row.itemId, name: row.name, subtitle: row.subtitle, right }
          })
        : buyRows.map((row) => ({ key: row.key, itemId: row.itemId, name: row.name, subtitle: row.subtitle, right: zenyText(row.price) })),
    [page, itemRows, buyRows, sellingMany, selected]
  )

  const open = useCallback(
    (key: string) => {
      if (!sellingMany || page !== 'items') return setPickedKey(key)
      setSelected((now) => {
        const next = new Set(now)
        if (next.has(key)) next.delete(key)
        else next.add(key)
        return next
      })
    },
    [sellingMany, page]
  )
  // The opened stack or piece is read from the storage as it is now, not from the (throttled) list.
  const pickedSource = useGame((store) => {
    if (pickedKey === null || page !== 'items') return undefined
    const id = pickedKey.slice(2)
    return pickedKey.startsWith('s:') ? store.state.account.storage.stacks[Number(id)] : store.state.account.storage.pieces[id]
  })
  const pickedRow: StorageRow | null = useMemo(
    () => (pickedKey === null || page !== 'items' ? null : rowByKey(gameStore.getState().state, data, pickedKey)),
    [pickedKey, page, pickedSource, worn, pricing]
  )
  const pickedLine = pickedKey === null || page !== 'shop' ? undefined : lines.find((line) => line.key === pickedKey)
  const pickedItemId = page === 'items' ? pickedRow?.itemId : pickedLine?.itemId
  // Selling the last of a stack removes it: the popup closes with it.
  useEffect(() => {
    if (pickedKey !== null && pickedItemId === undefined) setPickedKey(null)
  }, [pickedKey, pickedItemId])

  const total = results.length
  const footer =
    page === 'items' && total > 0 ? (
      <View style={{ padding: 10, gap: 6, alignItems: 'center' }}>
        <View testID="storage-count">
          <Text kind="small" tone="muted">{`Showing ${itemRows.length.toLocaleString('en-US')} of ${total.toLocaleString('en-US')}`}</Text>
        </View>
        {total > shown ? (
          <Button label="Show more" onPress={() => setPaging({ viewKey, shown: shown + STORAGE_PAGE_SIZE })} minWidth={140} testID="storage-more" />
        ) : null}
      </View>
    ) : undefined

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
        sellingMany={sellingMany}
        onSellMany={() => {
          setSellingMany(!sellingMany)
          setSelected(new Set())
          setPickedKey(null)
        }}
      />
      {sellingMany && page === 'items' ? (
        <SellManyBar
          results={results}
          selected={selected}
          onSelected={setSelected}
          refinedOrCarded={refinedOrCarded}
          onRefinedOrCarded={setRefinedOrCarded}
          onDone={() => {
            setSellingMany(false)
            setSelected(new Set())
          }}
        />
      ) : null}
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
        ListFooterComponent={footer}
        ListEmptyComponent={
          <View style={{ padding: 16 }}>
            <Text tone="muted">{page === 'items' ? 'Nothing here. Items the party finds are kept in storage.' : 'No item matches.'}</Text>
          </View>
        }
      />
      {pickedRow !== null && pickedRow.pieceId !== undefined ? (
        <PieceDetail row={{ ...pickedRow, pieceId: pickedRow.pieceId }} onClose={() => setPickedKey(null)} {...(onOpenRoute !== undefined && { onOpenRoute })} />
      ) : pickedItemId !== undefined ? (
        <ItemPopup itemId={pickedItemId} row={pickedRow} onClose={() => setPickedKey(null)} />
      ) : null}
      <AutoSellRules visible={autoSell} onClose={() => setAutoSell(false)} candidates={candidates} filterLabel={FILTERS.find((entry) => entry.key === filter)?.label ?? 'All'} />
    </View>
  )
}
