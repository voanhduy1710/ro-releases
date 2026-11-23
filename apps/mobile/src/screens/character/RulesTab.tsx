import { useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { tuning, type Character, type SkillRule } from '@ro-idle/game-core'
import { useGame } from '../../store/use-game.ts'
import { Button } from '../../ui/Button.tsx'
import { ItemIcon } from '../../ui/ItemIcon.tsx'
import { SkillIcon } from '../../ui/SkillIcon.tsx'
import { Text } from '../../ui/Text.tsx'
import { Window } from '../../ui/Window.tsx'
import { colors } from '../../ui/theme.ts'
import { useNotice } from './notice.tsx'
import { RuleEditor } from './RuleEditor.tsx'
import { buildRule, draftOf, newDraft, type RuleDraft } from './rule-draft.ts'
import { moveRule, nextRuleId, removeRule, replaceRule } from './rule-list.ts'
import { ruleIcon, ruleText } from './rule-text.ts'
import { CarriedWindow, RestockWindow } from './StockWindows.tsx'

/** Rules: the ordered "when / then" list with move and delete, the editor, the restock list and the carried potions. */
export function RulesTab({ character }: { character: Character }) {
  const data = useGame((store) => store.data)
  const { send, say } = useNotice()
  const [draft, setDraft] = useState<RuleDraft>(newDraft)
  const [editingId, setEditingId] = useState<string | null>(null)
  const rules = character.skillRules

  const save = (next: SkillRule[]): boolean => send({ kind: 'setSkillRules', characterId: character.id, rules: next })
  const reset = (): void => {
    setDraft(newDraft())
    setEditingId(null)
  }
  const submit = (): void => {
    const built = buildRule(draft, editingId ?? nextRuleId(rules))
    if ('problem' in built) return say(built.problem)
    if (editingId === null && rules.length >= tuning.maxSkillRules) return say(`A character has at most ${tuning.maxSkillRules} rules.`)
    if (save(editingId === null ? [...rules, built.rule] : replaceRule(rules, built.rule))) reset()
  }
  const edit = (rule: SkillRule): void => {
    say(null)
    setDraft(draftOf(rule))
    setEditingId(rule.id)
  }

  return (
    <>
      <Window title="Skill rules (first match wins)">
        {rules.length === 0 ? (
          <Text kind="body" tone="muted">
            No rules: the character attacks normally. Add one below.
          </Text>
        ) : null}
        {rules.map((rule, index) => {
          const icon = ruleIcon(rule, data)
          return (
            <View key={rule.id} style={[styles.rule, index < rules.length - 1 && styles.line, rule.id === editingId && styles.editing]}>
              <Text kind="heading" style={{ width: 16 }}>
                {index + 1}
              </Text>
              <Pressable accessibilityRole="button" accessibilityLabel={`Edit rule ${index + 1}`} onPress={() => edit(rule)} style={styles.ruleBody} testID={`rule-${index + 1}`}>
                {icon.kind === 'item' ? <ItemIcon itemId={icon.itemId} name={icon.name} /> : <SkillIcon aegisName={icon.aegisName} name={icon.name} />}
                <Text kind="label" style={{ flex: 1, minWidth: 0 }}>
                  {ruleText(rule, data)}
                </Text>
              </Pressable>
              <Button label="↑" minWidth={44} disabled={index === 0} onPress={() => void save(moveRule(rules, index, -1))} testID={`rule-up-${index + 1}`} />
              <Button label="↓" minWidth={44} disabled={index === rules.length - 1} onPress={() => void save(moveRule(rules, index, 1))} testID={`rule-down-${index + 1}`} />
              <Button
                label="×"
                minWidth={44}
                onPress={() => {
                  if (save(removeRule(rules, rule.id)) && editingId === rule.id) reset()
                }}
                testID={`rule-delete-${index + 1}`}
              />
            </View>
          )
        })}
      </Window>
      <View style={{ height: 6 }} />
      <RuleEditor character={character} draft={draft} onChange={setDraft} editing={editingId !== null} onSubmit={submit} onCancel={reset} />
      <View style={{ height: 6 }} />
      <RestockWindow character={character} />
      <View style={{ height: 6 }} />
      <CarriedWindow character={character} />
    </>
  )
}

const styles = StyleSheet.create({
  rule: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 4 },
  line: { borderBottomWidth: 1, borderBottomColor: colors.line },
  editing: { backgroundColor: '#eef2fb' },
  ruleBody: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 56 }
})
