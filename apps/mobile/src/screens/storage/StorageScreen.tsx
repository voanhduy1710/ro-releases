import { queryStorage, type StorageRow as CoreStorageRow } from '@ro-idle/game-core'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { FlatList, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { getGameData } from '../../data/game-data.ts'
import type { FeedEntry } from '../../store/feed.ts'
import { gameStore, useGame } from '../../store/use-game.ts'
import { TitleBar } from '../../ui/TitleBar.tsx'
import { Popup } from '../../ui/Popup.tsx'
import { TextField } from '../../ui/TextField.tsx'
import { lootPlan, sellBlock, type SellPlan } from './bulk-sell.ts'
import { Button } from '../../ui/Button.tsx'
import { Chip } from '../../ui/Chip.tsx'
import { EmptyState } from '../../ui/EmptyState.tsx'
import { SegmentedTabs } from '../../ui/SegmentedTabs.tsx'
import { Text } from '../../ui/Text.tsx'
import { colors, spacing } from '../../ui/theme.ts'
import { stackRuleCandidates } from './auto-sell-draft.ts'
import { AutoSellRules } from './AutoSellRules.tsx'
import { FilterBar, categoryChips } from './FilterBar.tsx'
import { ItemPopup } from './ItemPopup.tsx'
import { PieceDetail } from './PieceDetail.tsx'
import { SellLootButton } from './SellLootButton.tsx'
import { SellManyBar, SellManyTools } from './SellManyBar.tsx'
import { ROW_HEIGHT, StorageRowItem } from './StorageRowItem.tsx'
import { FILTERS, jobGoalSignature, jobNeeds, needText, matchesFilter, presenceOf, priceLevels, queryOf, recentItemIds, jobKeep, refineOres, supplyKeep, supplySignature, rowByKey, rowsOf, shopRows, stackRows, zeny as zenyText, wornPieceIds, type StorageFilter, type StorageRow, type StorageSort } from './storage-rows.ts'
import { useThrottled } from './throttle.ts'

const data = getGameData()
const pages = [
  { key: 'items', label: 'Items' },
  { key: 'shop', label: 'Shop' }
]

/** Rows the Items list shows at first, and how many more each "Show more" adds. */
export const STORAGE_PAGE_SIZE = 50

/** While drops come in, the Items list is worked out again at most this often. A filter, sort or search is at once. */
export const STORAGE_REFRESH_MS = 1_000

/** What a hidden tab reads in place of the feed, so a game event does not re-render it. */
const EMPTY_FEED: readonly FeedEntry[] = []
/** Sell loot from the state as it is at this moment (the tap that sells): fresh storage, prices, job keeps and supplies. */
function replanLootNow(): SellPlan {
  const now = gameStore.getState().state
  return lootPlan(stackRows(now, data), jobKeep(now, data), refineOres(data), supplyKeep(now, data))
}
/** What "Sell loot" reads while it is not on screen. */
const NO_LOOT: SellPlan = { stacks: [], pieceIds: [], items: 0, zeny: 0, skipped: { worn: 0, notBought: 0, special: 0 } }

/** A row the list draws: from the Items tab or the Shop tab, in the one shape the row component takes. */
interface Line {
  key: string
  itemId: number
  name: string
  subtitle: string
  right: string
  /** "Swordman needs 20" when a job goal still needs this item. */
  need?: string | undefined
  /** Whether "Qty" can pick part of this row (false for worn, unsellable or, without the tick, refined/carded). */
  canPick: boolean
}

/** A plain copy (unworn, +0, no cards) shares one visual stack with the other plain copies of its item. */
function isPlainCopy(row: StorageRow): boolean {
  return row.pieceId !== undefined && !row.worn && row.refine === 0 && row.cards.length === 0
}

/** The rows one tap (or one "Qty") picks: every plain copy of a plain piece, else just the row itself. */
function pickGroup(picked: StorageRow, rows: readonly StorageRow[], refinedOrCarded: boolean): StorageRow[] {
  const group = isPlainCopy(picked) ? rows.filter((row) => row.itemId === picked.itemId && isPlainCopy(row)) : [picked]
  return group.filter((row) => sellBlock(row, refinedOrCarded) === null)
}

interface Props {
  /** Opens another screen (Refine, Cards); the route file passes the router in. */
  onOpenRoute?: (route: string) => void
  /** False while another tab is in front: drops then do not redo the list; coming back shows the storage at once. */
  focused?: boolean
  inventory?: boolean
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
export function StorageScreen({ onOpenRoute, focused = true, inventory = false }: Props = {}) {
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
  // The category the owner picked; until then the screen opens on Recent when something dropped lately, else on All.
  const [chosen, setChosen] = useState<StorageFilter | null>(null)
  const openingFilter = (): StorageFilter => {
    if (inventory) return 'usable'
    const { feed: now, state: current } = gameStore.getState()
    const { stacks, pieces } = current.account.storage
    const held = new Set(Object.values(pieces).map((piece) => piece.itemId))
    // Recent opens only when something it would list is really in the storage (a sold-at-once drop is not).
    return recentItemIds(now).some((id) => (stacks[id] ?? 0) > 0 || held.has(id)) ? 'recent' : 'all'
  }
  const [opening, setOpening] = useState<StorageFilter>(openingFilter)
  useEffect(() => {
    if (focused && chosen === null) setOpening(openingFilter())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focused])
  // The Shop has no Recent: it reads as All there.
  const picked = chosen ?? opening
  const filter: StorageFilter = page === 'shop' && picked === 'recent' ? 'all' : picked
  const feedNow = useGame((store) => (focused ? store.feed : EMPTY_FEED))
  const feed = useThrottled(feedNow, STORAGE_REFRESH_MS, focused)
  const recentIds = useMemo(() => recentItemIds(feed), [feed])
  const recentKey = filter === 'recent' ? recentIds.join(',') : ''
  const [equipmentType, setEquipmentType] = useState<'equipment' | 'weapon' | 'armor'>('equipment')
  const [sort, setSort] = useState<StorageSort>('name')
  const [reversed, setReversed] = useState(false)
  const [query, setQuery] = useState('')
  const [pickedKey, setPickedKey] = useState<string | null>(null)
  const [autoSell, setAutoSell] = useState(false)
  // "Sell many": while on, a tap picks a row instead of opening it; one confirm sells every picked row.
  const [sellingMany, setSellingMany] = useState(false)
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set())
  const [quantities, setQuantities] = useState<Readonly<Record<string, number>>>({})
  const [quantityKey, setQuantityKey] = useState<string | null>(null)
  const [quantityText, setQuantityText] = useState('1')
  const [refinedOrCarded, setRefinedOrCarded] = useState(false)
  const ruleCount = useGame((store) => store.state.account.autoSellRules.length)

  // The page count starts again at one page whenever what is asked changes.
  const viewKey = `${page}|${filter}|${equipmentType}|${inventory}|${sort}|${reversed}|${query}`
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
    const ask = `${filter}|${equipmentType}|${inventory}|${sort}|${reversed}|${query}|${recentKey}`
    const nowWorn = wornPieceIds(now).join(',')
    const kept = last.current
    if (kept !== null && kept.storage === now.account.storage && kept.worn === nowWorn && kept.ask === ask) return kept.results
    const effective: StorageFilter = filter === 'equipment' ? equipmentType : filter
    const askQuery = queryOf({ filter: effective, sort, query, reversed })
    if (inventory && (filter === 'etc' || filter === 'usable')) askQuery.types = null
    const recentAt = new Map(recentIds.map((id, at) => [id, at]))
    const idOf = (row: CoreStorageRow): number => (row.kind === 'stack' ? row.itemId : row.piece.itemId)
    let fresh = queryStorage(now.account.storage, data, askQuery, now.characters).filter((row) => {
      const item = data.item(idOf(row))
      return item !== undefined && matchesFilter(item, effective, inventory) && (filter !== 'recent' || recentAt.has(item.id))
    })
    // Recent is ordered by when the item last dropped, newest first, not by the sort button.
    if (filter === 'recent') {
      fresh = fresh.sort((a, b) => recentAt.get(idOf(a))! - recentAt.get(idOf(b))!)
      if (reversed) fresh.reverse()
    }
    last.current = { storage: now.account.storage, worn: nowWorn, ask, results: fresh }
    return fresh
  }, [page, storage, worn, filter, equipmentType, inventory, sort, query, reversed, recentKey])
  const groupedResults = useMemo(() => {
    const seen = new Set<number>()
    return results.filter((row) => {
      if (row.kind !== 'piece' || row.wornBy !== null || row.piece.refine !== 0 || row.piece.cards.length !== 0) return true
      if (seen.has(row.piece.itemId)) return false
      seen.add(row.piece.itemId)
      return true
    })
  }, [results])
  const onShow = useMemo(() => groupedResults.slice(0, shown), [groupedResults, shown])
  // A stack sold out or a piece gone leaves the rows on show at once; amounts wait for the next refresh.
  const present = useGame((store) => (focused ? presenceOf(onShow, store.state.account.storage) : ''))
  const itemRows = useMemo(() => rowsOf(onShow, gameStore.getState().state, data), [onShow, present, pricing])
  const candidates = useMemo(() => (autoSell ? stackRuleCandidates(results, data) : []), [autoSell, results])
  const buyRows = useMemo(() => (page === 'shop' ? shopRows(gameStore.getState().state, data, { filter: filter === 'equipment' ? equipmentType : filter, query }) : []), [page, filter, equipmentType, query, zeny, pricing])
  // Plain unworn copies share a visual stack; their saved piece ids stay distinct for refine/cards/equip.
  const plainCopies = useMemo(() => {
    const groups = new Map<number, string[]>()
    for (const row of results) {
      if (row.kind !== 'piece' || row.wornBy !== null || row.piece.refine !== 0 || row.piece.cards.length !== 0) continue
      const keys = groups.get(row.piece.itemId) ?? []
      keys.push(`p:${row.piece.id}`)
      groups.set(row.piece.itemId, keys)
    }
    return groups
  }, [results])
  // Once per list, not per row: re-read when the characters or the shared storage change.
  // Goals only change on a tap, so the memo follows a small signature (not the characters, which change every tick).
  const goalsNow = useGame((store) => (focused ? jobGoalSignature(store.state) : ''))
  const goals = useThrottled(goalsNow, STORAGE_REFRESH_MS, focused)
  const needs = useMemo(() => jobNeeds(gameStore.getState().state, data), [goals, storage, worn])
  // "Sell loot" follows the same throttled storage, prices and job needs; nothing is worked out while it is not shown.
  const showLoot = focused && page === 'items' && !sellingMany
  // What every character's next job changes ask for: it changes with a job or a job change, which the signature follows.
  const keep = useMemo(() => jobKeep(gameStore.getState().state, data), [goals])
  // What the game takes from storage by itself (restock, rule items, companion food, Embryo): a small signature too.
  const suppliesNow = useGame((store) => (focused ? supplySignature(store.state) : ''))
  const suppliesKey = useThrottled(suppliesNow, STORAGE_REFRESH_MS, focused)
  const supplies = useMemo(() => supplyKeep(gameStore.getState().state, data), [suppliesKey, worn])
  const loot = useMemo(() => (showLoot ? lootPlan(stackRows(gameStore.getState().state, data), keep, refineOres(data), supplies) : NO_LOOT), [showLoot, storage, pricing, keep, supplies])
  const lines: Line[] = useMemo(
    () => {
      const needOf = (itemId: number): string | undefined => {
        const need = needs.get(itemId)
        return need === undefined ? undefined : needText(need)
      }
      return page === 'items'
        ? itemRows.map((row) => {
            const copies = row.pieceId !== undefined && !row.worn && row.refine === 0 && row.cards.length === 0 ? plainCopies.get(row.itemId) : undefined
            const count = copies?.length ?? row.amount
            const amount = row.pieceId === undefined || count > 1 ? `×${count.toLocaleString('en-US')}` : ''
            const picked = copies?.filter((key) => selected.has(key)).length ?? (selected.has(row.key) ? quantities[row.key] ?? row.amount : 0)
            // While "Sell many" is on, each row shows whether it is picked.
            const right = sellingMany ? `${picked > 0 ? '☑' : '☐'} ${picked > 0 && picked < count ? `${picked}/${count}` : amount}`.trim() : amount
            return { key: row.key, itemId: row.itemId, name: row.name, subtitle: row.subtitle, right, need: needOf(row.itemId), canPick: sellBlock(row, refinedOrCarded) === null }
          })
        : buyRows.map((row) => ({ key: row.key, itemId: row.itemId, name: row.name, subtitle: row.subtitle, right: zenyText(row.price), canPick: false }))
    },
    [page, itemRows, buyRows, needs, sellingMany, selected, quantities, plainCopies, refinedOrCarded]
  )

  const open = useCallback(
    (key: string) => {
      if (!sellingMany || page !== 'items') return setPickedKey(key)
      const picked = rowByKey(gameStore.getState().state, data, key)
      if (picked === null || sellBlock(picked, refinedOrCarded) !== null) return
      const same = pickGroup(picked, isPlainCopy(picked) ? rowsOf(results, gameStore.getState().state, data) : [], refinedOrCarded)
      const groupKeys = new Set(same.map((row) => row.key))
      setQuantities((counts) => Object.fromEntries(Object.entries(counts).filter(([rowKey]) => !groupKeys.has(rowKey))))
      setSelected((now) => {
        const next = new Set(now)
        const remove = same.every((row) => next.has(row.key))
        for (const row of same) { if (remove) next.delete(row.key); else next.add(row.key) }
        return next
      })
    },
    [sellingMany, page, results, refinedOrCarded]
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

  const total = groupedResults.length
  const quantityRow = quantityKey === null ? null : rowByKey(gameStore.getState().state, data, quantityKey)
  const quantityRows = quantityRow === null ? [] : pickGroup(quantityRow, isPlainCopy(quantityRow) ? rowsOf(results, gameStore.getState().state, data) : [], refinedOrCarded)
  const quantityMax = quantityRows.reduce((sum, row) => sum + row.amount, 0)
  const quantity = /^\d+$/.test(quantityText) ? Number(quantityText) : 0
  const chooseQuantity = (amount: number): void => {
    let left = amount
    const next = new Set(selected)
    const counts = { ...quantities }
    for (const row of quantityRows) {
      next.delete(row.key)
      delete counts[row.key]
      if (left > 0) {
        const take = Math.min(left, row.amount)
        next.add(row.key)
        counts[row.key] = take
        left -= take
      }
    }
    setSelected(next)
    setQuantities(counts)
    setQuantityKey(null)
  }
  // Picks from "Select all" are whole rows: a chosen quantity of those rows is dropped.
  const onSelected = (keys: ReadonlySet<string>, fullKeys: readonly string[] = []): void => {
    setSelected(keys)
    const full = new Set(fullKeys)
    setQuantities((counts) => Object.fromEntries(Object.entries(counts).filter(([key]) => keys.has(key) && !full.has(key))))
  }
  const categoryLabel = categoryChips(page === 'shop' ? 'shop' : 'items', inventory).find((chip) => chip.key === filter)?.label ?? 'All'
  const emptyText =
    page !== 'items' || query.trim() !== '' ? 'No item matches.'
    : filter === 'all' ? 'Nothing here. Items the party finds are kept in storage.'
    : `Nothing in ${categoryLabel} yet`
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
    <View style={{ flex: 1, backgroundColor: colors.screen.b, paddingTop: insets.top + 4, paddingHorizontal: 6 }}>
      <TitleBar title={inventory ? 'Items' : 'Storage'} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.md, marginBottom: spacing.md }}>
        <Text kind="heading" numberOfLines={1} style={{ flex: 1 }}>
          Zeny: {zenyText(zeny)}
        </Text>
        <Button label="Refine" onPress={() => onOpenRoute?.('/refine')} minWidth={44} testID="storage-refine" />
        <Button label="Cards" onPress={() => onOpenRoute?.('/cards')} minWidth={44} testID="storage-cards" />
        <Button label={inventory ? 'Storage' : 'Carried'} onPress={() => onOpenRoute?.(inventory ? '/storage' : '/items')} minWidth={44} testID="open-inventory" />
      </View>
      {!inventory ? <SegmentedTabs
        variant="segment"
        items={pages}
        activeKey={page}
        onSelect={(key) => {
          setPage(key)
          setPickedKey(null)
        }}
      /> : null}
      <FilterBar
        inventory={inventory}
        page={page === 'shop' ? 'shop' : 'items'}
        onQuery={setQuery}
        filter={filter}
        onFilter={setChosen}
        sortDisabled={filter === 'recent'}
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
          setQuantities({})
          setPickedKey(null)
        }}
      />
      {!inventory && filter === 'equipment' ? (
        <View style={{ flexDirection: 'row', gap: spacing.md, marginBottom: spacing.md }}>
          {([['equipment', 'Both'], ['weapon', 'Weapon'], ['armor', 'Armor']] as const).map(([key, label]) => (
            <Chip key={key} label={label} selected={equipmentType === key} onPress={() => setEquipmentType(key)} />
          ))}
        </View>
      ) : null}
      {filter === 'premium' ? <Text kind="small" tone="muted">Premium items you own. Special farming is planned by the owner.</Text> : null}
      {page === 'items' && !sellingMany ? (
        <View style={{ marginBottom: spacing.md }}>
          <SellLootButton plan={loot} replan={replanLootNow} />
        </View>
      ) : null}
      {sellingMany && page === 'items' ? (
        <SellManyTools
          results={results}
          selected={selected}
          onSelected={onSelected}
          refinedOrCarded={refinedOrCarded}
          onRefinedOrCarded={setRefinedOrCarded}
          onDone={() => {
            setSellingMany(false)
            setSelected(new Set())
          }}
        />
      ) : null}
      <FlatList
        style={{ flex: 1, backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.panelBorder, borderRadius: 3 }}
        data={lines}
        keyExtractor={(line) => line.key}
        renderItem={({ item }) => (
          <StorageRowItem rowKey={item.key} itemId={item.itemId} name={item.name} subtitle={item.subtitle} right={item.right} need={item.need} onPress={open}
            onQuantity={sellingMany && item.canPick ? (key) => { setQuantityKey(key); setQuantityText('1') } : undefined} />
        )}
        getItemLayout={(_, index) => ({ length: ROW_HEIGHT, offset: ROW_HEIGHT * index, index })}
        initialNumToRender={14}
        maxToRenderPerBatch={14}
        windowSize={9}
        removeClippedSubviews
        ListFooterComponent={footer}
        ListEmptyComponent={
          <EmptyState text={emptyText} />
        }
      />
      {/* Under the list (not over it), so the last row is never hidden and the list keeps scrolling. */}
      {sellingMany && page === 'items' ? (
        <SellManyBar selected={selected} quantities={quantities} onSelected={onSelected} refinedOrCarded={refinedOrCarded} keep={keep} supplies={supplies} />
      ) : null}
      {pickedRow !== null && pickedRow.pieceId !== undefined ? (
        <PieceDetail row={{ ...pickedRow, pieceId: pickedRow.pieceId }} onClose={() => setPickedKey(null)} {...(onOpenRoute !== undefined && { onOpenRoute })} />
      ) : pickedItemId !== undefined ? (
        <ItemPopup itemId={pickedItemId} row={pickedRow} onClose={() => setPickedKey(null)} />
      ) : null}
      <AutoSellRules visible={autoSell} onClose={() => setAutoSell(false)} candidates={candidates} filterLabel={filter === 'recent' ? 'Recent' : (FILTERS.find((entry) => entry.key === filter)?.label ?? 'All')} />
      <Popup visible={quantityRow !== null} title={quantityRow?.baseName ?? 'Quantity'} onRequestClose={() => setQuantityKey(null)} buttons={[
        { label: 'Cancel', onPress: () => setQuantityKey(null) },
        { label: 'Select', disabled: !Number.isSafeInteger(quantity) || quantity < 1 || quantity > quantityMax, onPress: () => chooseQuantity(quantity) }
      ]}>
        <Text>{quantityMax} available. Equipped gear is kept; refined/carded gear needs the extra tick.</Text>
        <TextField accessibilityLabel="Selection quantity" testID="selection-quantity" value={quantityText} onChangeText={setQuantityText} />
        <Button label={`Select all ${quantityMax} of this item`} onPress={() => chooseQuantity(quantityMax)} disabled={quantityMax === 0} />
      </Popup>
    </View>
  )
}
