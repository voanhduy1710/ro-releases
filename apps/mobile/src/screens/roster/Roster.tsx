import { creationProblem, tuning } from '@ro-idle/game-core'
import { useRouter } from 'expo-router'
import { useMemo, useState, type ReactNode } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { getGameData } from '../../data/game-data.ts'
import { gameStore, useGame } from '../../store/use-game.ts'
import { Button } from '../../ui/Button.tsx'
import { Popup } from '../../ui/Popup.tsx'
import { Text } from '../../ui/Text.tsx'
import { TextField } from '../../ui/TextField.tsx'
import { Window } from '../../ui/Window.tsx'
import { colors, minTouch, radius, spacing } from '../../ui/theme.ts'
import { lossText, partiesFightRisk, partyIds } from '../party/party-rows.ts'
import { useMoveConfirm } from '../party/MoveConfirm.tsx'
import { NoteLine, useSend } from '../party/use-send.tsx'
import { BuildPlanEditor } from './BuildPlanEditor.tsx'
import { deleteConfirmed, priceText, rosterCells, shortCreationProblem, type RosterCell } from './roster-cells.ts'

const data = getGameData()

/** The roster's cells as one string of what they show: worked out again only when a character, a slot or a party changes. */
function useCellsKey(): string {
  return useGame((store) => {
    const parts = Object.values(store.state.characters).map((one) => `${one.id}:${one.name}:${one.job}:${one.baseLevel}:${one.jobLevel}:${one.partyId ?? ''}`)
    const parties = Object.values(store.state.parties).map((party) => `${party.id}:${party.name}`)
    return `${store.state.account.slots}|${parts.join(',')}|${parties.join(',')}`
  })
}

/** One cell of the grid. With `onPick` a character cell picks it, and its own "⋯" button opens its page. */
function CellView({
  cell,
  problem,
  shortProblem,
  current,
  half,
  onOpen,
  onPick,
  onCreate,
  onBuy
}: {
  cell: RosterCell
  problem: string | null
  /** The problem as one short line for the tile; the full text is the tile's label. */
  shortProblem: string | null
  current: boolean
  /** Two columns when cells pick (room for the "⋯" button beside the name), else three. */
  half: boolean
  onOpen: (id: string) => void
  onPick: ((id: string) => void) | undefined
  onCreate: () => void
  onBuy: () => void
}) {
  if (cell.kind === 'character') {
    const body = (
      <>
        <Text kind="heading" numberOfLines={1}>
          {cell.name}
        </Text>
        <Text kind="small" tone="muted" numberOfLines={1}>
          {cell.line}
        </Text>
        <Text kind="small" tone={cell.party === null ? 'bad' : 'info'} numberOfLines={1}>
          {cell.party ?? 'no party'}
        </Text>
      </>
    )
    if (onPick === undefined) {
      return (
        <Pressable accessibilityRole="button" onPress={() => onOpen(cell.characterId)} style={[styles.cell, half && styles.half, styles.used]} testID={`roster-${cell.characterId}`}>
          {body}
        </Pressable>
      )
    }
    return (
      <View style={[styles.cell, half && styles.half, styles.used, styles.pickCell, current && styles.current]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Show ${cell.name}, ${cell.line}`}
          accessibilityState={{ selected: current }}
          onPress={() => onPick(cell.characterId)}
          style={styles.pickArea}
          testID={`roster-${cell.characterId}`}
        >
          {body}
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Party, build plan or delete: ${cell.name}`}
          onPress={() => onOpen(cell.characterId)}
          style={styles.manage}
          testID={`roster-manage-${cell.characterId}`}
        >
          <Text kind="heading" tone="info">
            ⋯
          </Text>
        </Pressable>
      </View>
    )
  }
  if (cell.kind === 'open') {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={problem === null ? '+ New. Free slot' : `+ New. ${problem}`}
        accessibilityState={{ disabled: problem !== null }}
        disabled={problem !== null}
        onPress={onCreate}
        style={[styles.cell, half && styles.half, styles.open, problem !== null && styles.blocked]}
        testID="roster-open"
      >
        <Text kind="heading" tone={problem === null ? 'info' : 'muted'}>
          + New
        </Text>
        <Text kind="small" tone="muted" numberOfLines={1}>
          {problem === null ? 'Free slot' : (shortProblem ?? problem)}
        </Text>
      </Pressable>
    )
  }
  return (
    <View style={[styles.cell, half && styles.half, styles.locked]} testID={cell.buyable ? 'roster-buyable' : 'roster-locked'}>
      <Text kind="small" tone="muted">
        Locked
      </Text>
      <Text kind="small">{priceText(cell.price)}</Text>
      {cell.buyable ? <Button label="Buy" onPress={onBuy} minWidth={60} testID="buy-slot" /> : null}
    </View>
  )
}

/** A character's page in the roster: its party (move it), its build plan, and Delete (the name must be typed). */
function CharacterSheet({ characterId, onClose }: { characterId: string; onClose: () => void }) {
  const character = useGame((store) => store.state.characters[characterId])
  const partiesKey = useGame((store) => partyIds(store.state).map((id) => `${id}\u0001${store.state.parties[id]?.name ?? id}`).join('\u0002'))
  const parties = partiesKey === '' ? [] : partiesKey.split('\u0002').map((one) => one.split('\u0001') as [string, string])
  const [page, setPage] = useState<'main' | 'plan' | 'delete'>('main')
  const [typed, setTyped] = useState('')
  const { note, send } = useSend()
  const move = useMoveConfirm()
  if (character === undefined) return null
  const close = (): void => {
    setPage('main')
    setTyped('')
    onClose()
  }

  if (page === 'plan') {
    return (
      <Popup visible title={`Build plan · ${character.name}`} onRequestClose={() => setPage('main')} buttons={[{ label: 'Back', onPress: () => setPage('main') }]}>
        <BuildPlanEditor characterId={characterId} />
      </Popup>
    )
  }
  if (page === 'delete') {
    const ok = deleteConfirmed(typed, character.name)
    const deleteLoss = lossText(`Deleting ${character.name}`, partiesFightRisk(gameStore.getState().state, [character.partyId]))
    return (
      <Popup
        visible
        title="Delete character?"
        onRequestClose={() => setPage('main')}
        buttons={[
          { label: 'Cancel', onPress: () => setPage('main') },
          {
            label: 'Delete',
            disabled: !ok,
            onPress: () => {
              if (ok && send({ kind: 'deleteCharacter', characterId })) close()
            }
          }
        ]}
      >
        <View style={{ gap: 6 }}>
          <Text>{`${character.name} is deleted for good. Worn gear and carried items go to the shared storage. Type the name to confirm.`}</Text>
          {deleteLoss === '' ? null : <Text tone="bad">{deleteLoss}</Text>}
          <TextField value={typed} onChangeText={setTyped} placeholder={character.name} invalid={typed !== '' && !ok} accessibilityLabel="Type the name" testID="delete-name" />
          <NoteLine note={note} />
        </View>
      </Popup>
    )
  }
  return (
    <Popup visible title={character.name} onRequestClose={close} buttons={[{ label: 'Close', onPress: close }]}>
      <View style={{ gap: 6 }}>
        <Text kind="small" tone="muted">
          Party: {character.partyId === null ? 'none' : (gameStore.getState().state.parties[character.partyId]?.name ?? character.partyId)}
        </Text>
        <Text kind="small">Move to:</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {parties.map(([id, name]) => (
            <Button
              key={id}
              label={name}
              selected={character.partyId === id}
              disabled={character.partyId === id}
              onPress={() => move.ask(characterId, id, () => send({ kind: 'assignToParty', characterId, partyId: id }))}
              minWidth={60}
              testID={`move-${id}`}
            />
          ))}
          <Button
            label="No party"
            disabled={character.partyId === null}
            onPress={() => move.ask(characterId, null, () => send({ kind: 'assignToParty', characterId, partyId: null }))}
            testID="move-none"
          />
        </View>
        <NoteLine note={note} />
        <View style={{ flexDirection: 'row', gap: 6 }}>
          <Button label="Build plan" onPress={() => setPage('plan')} style={{ flex: 1 }} testID="open-plan" />
          <Button label="Delete" onPress={() => setPage('delete')} style={{ flex: 1 }} testID="open-delete" />
        </View>
      </View>
      {move.popup}
    </Popup>
  )
}

/** The roster's own RO window, or no frame at all inside a sheet that already has a title. */
function Frame({ title, children }: { title: string | null; children: ReactNode }) {
  return title === null ? <View>{children}</View> : <Window title={title}>{children}</Window>
}

interface RosterProps {
  /** Character cells pick the character (the Character tab's switcher); their "⋯" opens the character's page. */
  onPick?: (id: string) => void
  /** The cell drawn as the one shown now. */
  currentId?: string
  /** Called before "+ New" leaves for character creation (the switcher closes its sheet). */
  onLeave?: () => void
}

/**
 * Stage 4 Task 9: the roster - 30 cells: the characters (job, level, party), the free slots (a tap opens character
 * creation), the locked slots with their price and, on the first, a Buy button. A character opens its page: move it to
 * a party, its build plan, delete it. Task 4.1: it lives in the Character tab's switcher sheet, where a tap picks the
 * character and "⋯" opens its page.
 */
export function Roster({ onPick, currentId, onLeave }: RosterProps = {}) {
  const router = useRouter()
  const key = useCellsKey()
  const zeny = useGame((store) => store.state.account.zeny)
  const cells = useMemo(() => rosterCells(gameStore.getState().state, data), [key])
  const problem = useMemo(() => creationProblem(gameStore.getState().state), [key])
  const shortProblem = useMemo(() => shortCreationProblem(gameStore.getState().state), [key])
  const [openId, setOpenId] = useState<string | null>(null)
  const [buying, setBuying] = useState(false)
  const { note, send } = useSend()
  const price = tuning.slotPriceZeny
  const used = cells.filter((cell) => cell.kind === 'character').length
  const slots = cells.filter((cell) => cell.kind !== 'locked').length
  return (
    // In the switcher's sheet the sheet's title names it: the count is a small line, not a second window title.
    <Frame title={onPick === undefined ? `Roster · ${used} / ${slots} slots` : null}>
      <Text kind="small" tone="muted" style={styles.count} testID="roster-count">
        {onPick === undefined ? `Zeny: ${priceText(zeny)}` : `${used} / ${slots} slots used · Zeny: ${priceText(zeny)}`}
      </Text>
      <View style={styles.grid}>
        {cells.map((cell) => (
          <CellView
            key={cell.key}
            cell={cell}
            problem={problem}
            shortProblem={shortProblem}
            half={onPick !== undefined}
            current={cell.kind === 'character' && cell.characterId === currentId}
            onOpen={setOpenId}
            onPick={onPick}
            onCreate={() => {
              onLeave?.()
              router.push(onPick === undefined ? '/create' : '/create?from=character')
            }}
            onBuy={() => setBuying(true)}
          />
        ))}
      </View>
      <NoteLine note={note} />
      <Popup
        visible={buying}
        title="Buy a character slot?"
        onRequestClose={() => setBuying(false)}
        buttons={[
          { label: 'Cancel', onPress: () => setBuying(false) },
          {
            label: `Buy for ${priceText(price)}`,
            onPress: () => {
              setBuying(false)
              send({ kind: 'buySlot' }, 'One more character slot.')
            }
          }
        ]}
      >
        <Text>
          {zeny < price
            ? `A slot costs ${priceText(price)}; the purse holds only ${priceText(zeny)}.`
            : `A slot costs ${priceText(price)}. Zeny left after: ${priceText(zeny - price)}.`}
        </Text>
      </Popup>
      {openId !== null ? <CharacterSheet characterId={openId} onClose={() => setOpenId(null)} /> : null}
    </Frame>
  )
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  cell: { width: '31%', flexGrow: 1, minHeight: 72, padding: spacing.md, borderRadius: radius.card, borderWidth: 1, justifyContent: 'center', gap: spacing.xs },
  used: { borderColor: colors.panelBorder, backgroundColor: colors.panel },
  open: { borderColor: colors.accent, borderStyle: 'dashed', backgroundColor: colors.buttonFlat, alignItems: 'center' },
  blocked: { opacity: 0.6 },
  locked: { borderColor: colors.line, backgroundColor: colors.placeholder, alignItems: 'center' },
  half: { width: '48%' },
  // A 2 dp border on every pick tile, so the chosen one's colour change moves nothing.
  pickCell: { padding: 0, flexDirection: 'row', alignItems: 'stretch', gap: spacing.md, borderWidth: 2 },
  pickArea: { flex: 1, minWidth: 0, minHeight: 72, padding: spacing.sm, justifyContent: 'center' },
  manage: { width: minTouch, minHeight: minTouch, alignItems: 'center', justifyContent: 'center' },
  current: { borderColor: colors.chipSelected },
  count: { marginBottom: spacing.md }
})
