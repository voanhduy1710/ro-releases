import { StyleSheet, View } from 'react-native'
import type { Character, RuleCondition } from '@ro-idle/game-core'
import { useGame } from '../../store/use-game.ts'
import { Button } from '../../ui/Button.tsx'
import { Text } from '../../ui/Text.tsx'
import { Window } from '../../ui/Window.tsx'
import { ChoiceRow } from './ChoiceRow.tsx'
import {
  ACTION_CHOICES,
  buildRule,
  CONDITION_CHOICES,
  defaultNumber,
  itemChoices,
  skillChoices,
  statusChoices,
  type RuleDraft
} from './rule-draft.ts'
import { ruleText, statusText } from './rule-text.ts'
import { Stepper } from './Stepper.tsx'
import { useStateView } from './use-derived.ts'

interface Props {
  character: Character
  draft: RuleDraft
  onChange: (draft: RuleDraft) => void
  /** True while a saved rule is being changed rather than a new one made. */
  editing: boolean
  onSubmit: () => void
  onCancel: () => void
}

/** Builds one rule from pickers: when (a condition and its number), then what (a skill, an item, sit, attack). */
export function RuleEditor({ character, draft, onChange, editing, onSubmit, onCancel }: Props) {
  const data = useGame((store) => store.data)
  const state = useStateView()
  const skills = skillChoices(character, data)
  const items = itemChoices(character, state, data)
  const statuses = statusChoices(character, data)
  const unit = CONDITION_CHOICES.find((choice) => choice.kind === draft.condition)?.unit ?? null
  const skill = skills.find((choice) => choice.skillId === draft.skillId)
  const built = buildRule(draft, 'preview')
  const set = (change: Partial<RuleDraft>): void => onChange({ ...draft, ...change })

  return (
    <Window title={editing ? 'Edit rule' : 'New rule'}>
      <ChoiceRow
        title="When"
        options={CONDITION_CHOICES.map((choice) => ({ key: choice.kind, label: choice.label }))}
        value={draft.condition}
        onChange={(condition: RuleCondition['kind']) => set({ condition, number: defaultNumber(condition) })}
      />
      {unit !== null ? (
        <View style={styles.numberLine}>
          <Stepper value={draft.number} step={unit === '%' ? 5 : 1} min={1} max={unit === '%' ? 100 : 99} onChange={(number) => set({ number })} testID="rule-number" />
          <Text kind="label" tone="muted">
            {unit === '%' ? 'percent' : 'monsters'}
          </Text>
        </View>
      ) : null}
      {draft.condition === 'selfLacksStatus' ? (
        <ChoiceRow
          title="Buff the character must lack"
          options={statuses.map((status) => ({ key: status, label: statusText(status) }))}
          value={draft.status}
          onChange={(status) => set({ status })}
          emptyText="No learned skill gives a buff."
        />
      ) : null}
      <ChoiceRow title="Then" options={ACTION_CHOICES.map((choice) => ({ key: choice.kind, label: choice.label }))} value={draft.action} onChange={(action) => set({ action })} />
      {draft.action === 'skill' ? (
        <>
          <ChoiceRow
            title="Skill"
            options={skills.map((choice) => ({ key: choice.skillId, label: choice.name }))}
            value={draft.skillId}
            onChange={(skillId) => set({ skillId, level: skills.find((choice) => choice.skillId === skillId)?.learned ?? 1, aim: 'default' })}
            emptyText="No learned skill can be used by a rule yet."
          />
          {skill !== undefined ? (
            <View style={styles.numberLine}>
              <Stepper value={Math.min(draft.level, skill.learned)} step={1} min={1} max={skill.learned} onChange={(level) => set({ level })} testID="rule-level" />
              <Text kind="label" tone="muted">{`level (learned ${skill.learned})`}</Text>
            </View>
          ) : null}
          {skill?.askAim === true ? (
            <ChoiceRow
              title="Aim at"
              options={[
                { key: 'default', label: 'Usual' },
                { key: 'self', label: 'Self' },
                { key: 'enemy', label: 'Enemy' }
              ]}
              value={draft.aim}
              onChange={(aim) => set({ aim })}
            />
          ) : null}
        </>
      ) : null}
      {draft.action === 'item' ? (
        <ChoiceRow
          title="Item"
          options={items.map((choice) => ({ key: choice.itemId, label: choice.name }))}
          value={draft.itemId}
          onChange={(itemId) => set({ itemId })}
          emptyText="No healing item carried or in storage."
        />
      ) : null}
      <Text kind="label" tone={'rule' in built ? 'normal' : 'muted'} style={{ marginVertical: 4 }}>
        {'rule' in built ? ruleText(built.rule, data) : built.problem}
      </Text>
      <View style={styles.buttons}>
        <Button label={editing ? 'Save rule' : 'Add rule'} onPress={onSubmit} minWidth={110} testID="submit-rule" />
        {editing ? <Button label="Cancel" onPress={onCancel} minWidth={80} /> : null}
      </View>
    </Window>
  )
}

const styles = StyleSheet.create({
  numberLine: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  buttons: { flexDirection: 'row', gap: 8 }
})
