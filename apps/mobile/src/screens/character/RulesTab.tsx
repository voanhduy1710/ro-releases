import { useEffect, useRef, useState } from 'react'
import { Pressable, StyleSheet, Switch, View } from 'react-native'
import { skillRulesProblem, tuning, type Character, type SkillRule } from '@ro-idle/game-core'
import { useGame } from '../../store/use-game.ts'
import { Button } from '../../ui/Button.tsx'
import { ItemIcon } from '../../ui/ItemIcon.tsx'
import { Popup } from '../../ui/Popup.tsx'
import { SkillIcon } from '../../ui/SkillIcon.tsx'
import { Text } from '../../ui/Text.tsx'
import { Window } from '../../ui/Window.tsx'
import { colors } from '../../ui/theme.ts'
import { NoticeLine, useNotice } from './notice.tsx'
import { RuleDragHandle } from './RuleDragHandle.tsx'
import { RuleEditor } from './RuleEditor.tsx'
import { copiedRules, copyTargets } from './rule-copy.ts'
import { buildRule, draftOf, newDraft, type RuleDraft } from './rule-draft.ts'
import { dropIndex, moveRuleTo, nextRuleId, removeRule, replaceRule } from './rule-list.ts'
import { actionTitle, aimText, conditionText, lacksSkill, ruleIcon } from './rule-text.ts'
import { CarriedWindow, RestockWindow } from './StockWindows.tsx'

/**
 * Rules (stage 5 mockups "skill rules"): the ordered list, first rule that holds wins; drag the handle to reorder,
 * the switch turns a rule off without deleting it, a tap opens the editor. Then the restock list and carried potions.
 */
export function RulesTab({ character }: { character: Character }) {
  const data = useGame((store) => store.data)
  const { send, say } = useNotice()
  const [draft, setDraft] = useState<RuleDraft>(newDraft)
  /** The rule open in the editor: its id, `'new'`, or null when the editor is closed. */
  const [editing, setEditing] = useState<string | 'new' | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [copyOpen, setCopyOpen] = useState(false)
  /** The row being dragged and how far, for the row's offset while the finger is down. */
  const [drag, setDrag] = useState<{ index: number; dy: number } | null>(null)
  const rows = useRef<({ y: number; height: number } | undefined)[]>([])
  const rules = character.skillRules
  // Another character on the same tab starts with the editor, copy dialog and drag closed (review L6). A safety net:
  // CharacterScreen keys the tab body by the character id, so today the tab remounts anyway (batch review L-6).
  useEffect(() => {
    setEditing(null)
    setDraft(newDraft())
    setProblem(null)
    setCopyOpen(false)
    setDrag(null)
  }, [character.id])

  const save = (next: SkillRule[]): boolean => send({ kind: 'setSkillRules', characterId: character.id, rules: next })
  const close = (): void => {
    setEditing(null)
    setProblem(null)
    say(null)
  }
  const open = (rule: SkillRule | null): void => {
    say(null)
    setProblem(null)
    setDraft(rule === null ? newDraft() : draftOf(rule))
    setEditing(rule === null ? 'new' : rule.id)
  }
  const submit = (): void => {
    const built = buildRule(draft, editing === 'new' || editing === null ? nextRuleId(rules) : editing)
    if ('problem' in built) return setProblem(built.problem)
    const next = editing === 'new' ? [...rules, built.rule] : replaceRule(rules, built.rule)
    // A refusal is the notice line's, inside the popup, with its real reason.
    if (save(next)) close()
  }
  const editingIndex = editing === null || editing === 'new' ? null : rules.findIndex((rule) => rule.id === editing)

  return (
    <>
      <Window title={`Skill rules · ${character.name} (${data.job(character.job)?.displayName ?? character.job})`}>
        <Text kind="small" tone="muted" style={{ marginBottom: 4 }}>
          The first rule that holds wins; otherwise the character attacks. Drag ⠿ to reorder; the switch turns a rule off without deleting it. Tap a rule to edit it.
        </Text>
        {rules.length === 0 ? (
          <Text kind="body" tone="muted">
            No rules: the character attacks normally. Add one below.
          </Text>
        ) : null}
        {rules.map((rule, index) => (
          <RuleRow
            key={rule.id}
            rule={rule}
            index={index}
            character={character}
            last={index === rules.length - 1}
            offset={drag?.index === index ? drag.dy : 0}
            onLayout={(layout) => (rows.current[index] = layout)}
            onEdit={() => open(rule)}
            onToggle={(on) => void save(replaceRule(rules, on ? withoutSwitch(rule) : { ...rule, enabled: false }))}
            onDrag={(dy) => setDrag({ index, dy })}
            onDrop={(dy) => {
              setDrag(null)
              const to = dropIndex(rows.current.slice(0, rules.length), index, dy)
              if (to !== index) save(moveRuleTo(rules, index, to))
            }}
            onStep={(step) => {
              const to = index + step
              if (to >= 0 && to < rules.length) save(moveRuleTo(rules, index, to))
            }}
          />
        ))}
        <NoticeLine />
        <View style={styles.footer}>
          <Button label="+ Add rule" disabled={rules.length >= tuning.maxSkillRules} onPress={() => open(null)} style={{ flex: 1 }} testID="new-rule" />
          <Button label="Copy list to…" disabled={rules.length === 0} onPress={() => setCopyOpen(true)} style={{ flex: 1 }} testID="copy-rules" />
        </View>
      </Window>
      <Popup visible={editing !== null} title={editingIndex === null ? 'New rule' : `Edit rule ${editingIndex + 1}`} onRequestClose={close}>
        {editing !== null ? (
          <RuleEditor
            character={character}
            draft={draft}
            onChange={(next) => {
              setDraft(next)
              setProblem(null)
            }}
            number={editingIndex === null ? null : editingIndex + 1}
            problem={problem}
            onSubmit={submit}
            onCancel={close}
            {...(editingIndex !== null && editing !== null && editing !== 'new' ? { onDelete: () => save(removeRule(rules, editing)) && close() } : {})}
          />
        ) : null}
        <NoticeLine />
      </Popup>
      <CopyPopup visible={copyOpen} character={character} onClose={() => setCopyOpen(false)} />
      <View style={{ height: 6 }} />
      <RestockWindow character={character} />
      <View style={{ height: 6 }} />
      <CarriedWindow character={character} />
    </>
  )
}

/** A rule turned back on loses the field, as a rule that was never turned off. */
function withoutSwitch(rule: SkillRule): SkillRule {
  const { enabled: _enabled, ...rest } = rule
  return rest
}

interface RowProps {
  rule: SkillRule
  index: number
  character: Character
  last: boolean
  offset: number
  onLayout: (layout: { y: number; height: number }) => void
  onEdit: () => void
  onToggle: (on: boolean) => void
  onDrag: (dy: number) => void
  onDrop: (dy: number) => void
  onStep: (step: -1 | 1) => void
}

function RuleRow({ rule, index, character, last, offset, onLayout, onEdit, onToggle, onDrag, onDrop, onStep }: RowProps) {
  const data = useGame((store) => store.data)
  const icon = ruleIcon(rule, data)
  const on = rule.enabled !== false
  const missing = lacksSkill(rule, character)
  const aim = aimText(rule, data)
  return (
    <View
      onLayout={(event) => onLayout({ y: event.nativeEvent.layout.y, height: event.nativeEvent.layout.height })}
      style={[styles.rule, !last && styles.line, offset !== 0 && styles.dragging, { transform: [{ translateY: offset }] }]}
      testID={`rule-${index + 1}`}
    >
      <RuleDragHandle index={index} onMove={onDrag} onDrop={onDrop} onStep={onStep} />
      <Pressable accessibilityRole="button" accessibilityLabel={`Edit rule ${index + 1}`} onPress={onEdit} style={[styles.ruleBody, !on && styles.off]}>
        {icon.kind === 'item' ? <ItemIcon itemId={icon.itemId} name={icon.name} /> : <SkillIcon aegisName={icon.aegisName} name={icon.name} />}
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text kind="small" tone="muted">{`${index + 1}. ${conditionText(rule.when, data)}`}</Text>
          <View style={styles.titleLine}>
            <Text kind="heading">{actionTitle(rule.then, data)}</Text>
            {missing ? <Chip text="not learned yet" bad /> : aim !== null ? <Chip text={aim} /> : null}
          </View>
        </View>
      </Pressable>
      <Switch
        accessibilityLabel={`Rule ${index + 1} on`}
        value={on}
        onValueChange={onToggle}
        trackColor={{ false: colors.line, true: colors.accent }}
        thumbColor={colors.white}
        {...WEB_THUMB}
        testID={`rule-switch-${index + 1}`}
      />
    </View>
  )
}

function Chip({ text, bad = false }: { text: string; bad?: boolean }) {
  return (
    <View style={[styles.chip, bad && styles.chipBad]}>
      <Text kind="small" tone={bad ? 'bad' : 'info'}>
        {text}
      </Text>
    </View>
  )
}

/**
 * "Copy the rule list" (owner's rule): only characters of the same job line may be chosen; rules with skills the
 * other character lacks arrive switched off. The chosen characters' own lists are replaced.
 */
function CopyPopup({ visible, character, onClose }: { visible: boolean; character: Character; onClose: () => void }) {
  const data = useGame((store) => store.data)
  const characters = useGame((store) => store.state.characters)
  const { send, say } = useNotice()
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set())
  const lines = copyTargets(character, Object.values(characters), data)
  // Only characters still offered count: one deleted or changed to another job line meanwhile is dropped.
  const targets = lines.filter((line) => line.offered && chosen.has(line.character.id)).map((line) => line.character)
  const close = (): void => {
    setChosen(new Set())
    say(null)
    onClose()
  }
  const copy = (): void => {
    // Every list is checked before any is sent, so a refused one does not leave the copy half done.
    const lists = targets.map((target) => ({ target, rules: copiedRules(character, target) }))
    const refused = lists.find((list) => skillRulesProblem(list.rules) !== null)
    if (refused !== undefined) return say(`${refused.target.name}: ${skillRulesProblem(refused.rules)}`)
    for (const list of lists) if (!send({ kind: 'setSkillRules', characterId: list.target.id, rules: list.rules })) return
    close()
  }
  const count = character.skillRules.length
  return (
    <Popup
      visible={visible}
      title="Copy the rule list"
      onRequestClose={close}
      buttons={[
        { label: 'Cancel', onPress: close },
        { label: 'Copy', onPress: copy, disabled: targets.length === 0 }
      ]}
    >
      <Text kind="body" style={{ marginBottom: 4 }}>{`Copy ${character.name}'s ${count} ${count === 1 ? 'rule' : 'rules'} to:`}</Text>
      {lines.length === 0 ? <Text kind="body" tone="muted">There is no other character.</Text> : null}
      {lines.map((line, index) => (
        <View key={line.character.id} style={[styles.copyLine, index < lines.length - 1 && styles.line]}>
          <Switch
            accessibilityLabel={`Copy to ${line.character.name}`}
            value={chosen.has(line.character.id)}
            disabled={!line.offered}
            onValueChange={(on) => {
              const next = new Set(chosen)
              if (on) next.add(line.character.id)
              else next.delete(line.character.id)
              setChosen(next)
            }}
            trackColor={{ false: colors.line, true: colors.accent }}
            thumbColor={colors.white}
            {...WEB_THUMB}
          />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text kind="body" tone={line.offered ? 'normal' : 'muted'}>{`${line.character.name} · ${data.job(line.character.job)?.displayName ?? line.character.job}`}</Text>
            <Text kind="small" tone="muted">{line.note}</Text>
          </View>
        </View>
      ))}
      <NoticeLine />
    </Popup>
  )
}

const styles = StyleSheet.create({
  rule: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6, backgroundColor: colors.panel },
  line: { borderBottomWidth: 1, borderBottomColor: colors.line, borderStyle: 'dashed' },
  dragging: { zIndex: 2, elevation: 4, shadowColor: colors.black, shadowOpacity: 0.2, shadowRadius: 6, shadowOffset: { width: 0, height: 2 } },
  ruleBody: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 52 },
  off: { opacity: 0.45 },
  titleLine: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  chip: { borderRadius: 10, paddingHorizontal: 7, paddingVertical: 1, backgroundColor: colors.ruleChip },
  chipBad: { backgroundColor: colors.ruleChipBad },
  footer: { flexDirection: 'row', gap: 8, marginTop: 10 },
  copyLine: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 }
})

/** react-native-web paints the "on" thumb with its own prop; white as on the phone. */
const WEB_THUMB = { activeThumbColor: colors.white } as object
