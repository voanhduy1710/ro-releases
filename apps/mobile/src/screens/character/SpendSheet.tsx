import { useMemo, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import type { Stat } from '@ro-idle/game-data'
import { isRuleError, raiseStat, type Character, type Derived } from '@ro-idle/game-core'
import { dispatch, useGame } from '../../store/use-game.ts'
import { Button } from '../../ui/Button.tsx'
import { Sheet } from '../../ui/Sheet.tsx'
import { Text } from '../../ui/Text.tsx'
import { showToast } from '../../ui/toast-store.ts'
import { spacing } from '../../ui/theme.ts'
import { affordableRaises, statRows, statusNumbers } from './stat-rows.ts'
import { useDerived } from './use-derived.ts'

/**
 * The character with the drafted raises applied, one at a time through the engine's own `raiseStat` (so each raise
 * costs what the drafted value makes it cost). A raise the character can no longer pay for is dropped.
 */
export function draftCharacter(character: Character, order: readonly Stat[]): { character: Character; order: Stat[] } {
  let current = character
  const kept: Stat[] = []
  for (const stat of order) {
    const next = raiseStat(current, stat)
    if (isRuleError(next)) continue
    current = next
    kept.push(stat)
  }
  return { character: current, order: kept }
}

/** "STR +5, DEX +3": each drafted stat once, in the order it was first raised. */
export function raisedText(order: readonly Stat[]): string {
  const counts = new Map<Stat, number>()
  for (const stat of order) counts.set(stat, (counts.get(stat) ?? 0) + 1)
  return [...counts].map(([stat, count]) => `${stat.toUpperCase()} +${count}`).join(', ')
}

interface PreviewLine { name: string; now: string; next: string }

function previewLines(character: Character, now: Derived, next: Derived, draft: Character): PreviewLine[] {
  const a = statusNumbers(character, now)
  const b = statusNumbers(draft, next)
  return [
    { name: 'ATK', now: a.atk, next: b.atk },
    { name: 'MATK', now: a.matk, next: b.matk },
    { name: 'HIT', now: a.hit, next: b.hit },
    { name: 'FLEE', now: a.flee, next: b.flee },
    { name: 'ASPD', now: a.aspd, next: b.aspd },
    { name: 'HP', now: String(now.maxHp), next: String(next.maxHp) }
  ]
}

interface Props {
  characterId: string
  visible: boolean
  onClose: () => void
}

/**
 * Spend status points as a draft: + and − per stat (×1 or ×10), what is left, and what the draft would make of the
 * numbers. Nothing is sent until Apply, which sends one `raiseStat` per drafted point in the drafted order and stops at
 * the first refusal. Closing throws the draft away.
 */
export function SpendSheet({ characterId, visible, onClose }: Props) {
  const character = useGame((store) => store.state.characters[characterId])
  if (character === undefined || !visible) return null
  return <SpendSheetBody character={character} onClose={onClose} />
}

function SpendSheetBody({ character, onClose }: { character: Character; onClose: () => void }) {
  const [order, setOrder] = useState<Stat[]>([])
  const [perPress, setPerPress] = useState<1 | 10>(1)
  const [error, setError] = useState<string | null>(null)
  const draft = useMemo(() => draftCharacter(character, order), [character, order])
  const now = useDerived(character)
  const next = useDerived(draft.character)
  const rows = statRows(draft.character, { stats: draft.character.stats })
  const drafted = draft.order

  const plus = (stat: Stat): void => {
    const times = affordableRaises(draft.character, stat, perPress)
    if (times === 0) return
    setError(null)
    setOrder([...drafted, ...Array.from({ length: times }, () => stat)])
  }
  const minus = (stat: Stat): void => {
    // Takes back up to the per-press count of the latest drafted raises of that stat.
    let left = perPress
    const kept = [...drafted]
    for (let i = kept.length - 1; i >= 0 && left > 0; i--) {
      if (kept[i] === stat) {
        kept.splice(i, 1)
        left -= 1
      }
    }
    setError(null)
    setOrder(kept)
  }
  const close = (): void => {
    setOrder([])
    setError(null)
    onClose()
  }
  const apply = (): void => {
    let done = 0
    for (const stat of drafted) {
      const refused = dispatch({ kind: 'raiseStat', characterId: character.id, stat })
      if (refused !== null) {
        setError(refused.message)
        setOrder(drafted.slice(done))
        if (done > 0) showToast(`Raised ${raisedText(drafted.slice(0, done))}`, 'good')
        return
      }
      done += 1
    }
    if (done > 0) showToast(`Raised ${raisedText(drafted)}`, 'good')
    close()
  }

  const lines = previewLines(character, now, next, draft.character)
  return (
    <Sheet
      visible
      title="Spend points"
      onRequestClose={close}
      testID="spend-sheet"
      footer={
        <View style={styles.footer}>
          <Button label="Cancel" onPress={close} testID="spend-cancel" />
          <Button label="Apply" primary disabled={drafted.length === 0} onPress={apply} testID="spend-apply" />
        </View>
      }
    >
      <View style={styles.top}>
        <Text kind="label" testID="spend-remaining" style={{ flex: 1 }}>{`${draft.character.statPoints} points left`}</Text>
        <Button label="×1" selected={perPress === 1} onPress={() => setPerPress(1)} minWidth={48} testID="per-press-1" />
        <Button label="×10" selected={perPress === 10} onPress={() => setPerPress(10)} minWidth={48} testID="per-press-10" />
      </View>
      {rows.map((row) => {
        const raised = drafted.some((stat) => stat === row.stat)
        return (
          <View key={row.stat} style={styles.row} testID={`spend-row-${row.stat}`}>
            <Text kind="label" style={styles.statName}>{row.label}</Text>
            <Text kind="number" style={styles.value} testID={`spend-value-${row.stat}`}>{String(row.base)}</Text>
            <Text kind="small" tone="muted" style={{ flex: 1 }} testID={`spend-cost-${row.stat}`}>
              {row.cost === null ? 'maximum' : `next costs ${row.cost}`}
            </Text>
            <Button
              label="−"
              minWidth={44}
              disabled={!raised}
              onPress={() => minus(row.stat)}
              accessibilityLabel={`Lower ${row.label}`}
              testID={`lower-${row.stat}`}
            />
            <Button
              label={perPress === 10 ? '+10' : '+'}
              minWidth={44}
              disabled={!row.canRaise}
              onPress={() => plus(row.stat)}
              accessibilityLabel={`Raise ${row.label}${row.cost === null ? '' : `, costs ${row.cost}`}`}
              {...(row.canRaise ? {} : { accessibilityHint: row.reason ?? 'Not enough stat points' })}
              testID={`raise-${row.stat}`}
            />
          </View>
        )
      })}
      <View style={styles.preview}>
        {lines.map((line) => (
          <Text key={line.name} kind="small" tone={line.now === line.next ? 'muted' : 'good'} style={styles.previewCell} testID={`preview-${line.name}`}>
            {line.now === line.next ? `${line.name} ${line.now}` : `${line.name} ${line.now} → ${line.next}`}
          </Text>
        ))}
      </View>
      {error === null ? null : (
        <Text kind="label" tone="bad" testID="spend-error">{error}</Text>
      )}
    </Sheet>
  )
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 44 },
  statName: { width: 40 },
  value: { width: 40 },
  preview: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  previewCell: { flexBasis: '45%', flexGrow: 1 },
  footer: { flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.md }
})
