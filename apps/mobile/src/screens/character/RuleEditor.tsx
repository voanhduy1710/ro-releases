import { useState } from 'react'
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native'
import { aimedAction, GROUP_SIZE, type Character } from '@ro-idle/game-core'
import { useGame } from '../../store/use-game.ts'
import { Button } from '../../ui/Button.tsx'
import { SkillIcon } from '../../ui/SkillIcon.tsx'
import { Text } from '../../ui/Text.tsx'
import { colors } from '../../ui/theme.ts'
import { ChoiceRow } from './ChoiceRow.tsx'
import { ConditionPicker } from './ConditionPicker.tsx'
import { ACTION_CHOICES, buildRule, draftCondition, itemChoices, skillChoices, type Aim, type RuleDraft } from './rule-draft.ts'
import { allyAimText, conditionPhrase } from './rule-text.ts'
import { Stepper } from './Stepper.tsx'
import { useStateView } from './use-derived.ts'

interface Props {
  character: Character
  draft: RuleDraft
  onChange: (draft: RuleDraft) => void
  /** Shown in the title: "Edit rule 3"; null for a new rule. */
  number: number | null
  /** What is wrong with the last save attempt, if anything. */
  problem: string | null
  onSubmit: () => void
  onCancel: () => void
  /** Only for a saved rule. */
  onDelete?: () => void
}

/**
 * The rule editor (stage 5 mockup "rule editor"): the conditions as cards that must all hold, or any one ("All
 * of these" / "Any of these"), then the action — a skill with its level and whom it goes at, an item, sitting or
 * a plain attack.
 */
export function RuleEditor({ character, draft, onChange, number, problem, onSubmit, onCancel, onDelete }: Props) {
  const data = useGame((store) => store.data)
  const state = useStateView()
  const { height } = useWindowDimensions()
  /** Index of the condition being changed, `'new'` while one is added, null when the picker is closed. */
  const [picking, setPicking] = useState<number | 'new' | null>(null)
  /** Set by the first press of Save: a rule that is still incomplete shows no red text before then. */
  const [attempted, setAttempted] = useState(false)
  const skills = skillChoices(character, data)
  const items = itemChoices(character, state, data)
  const skill = skills.find((choice) => choice.skillId === draft.skillId)
  const built = buildRule(draft, 'preview')
  const set = (change: Partial<RuleDraft>): void => onChange({ ...draft, ...change })
  const { conditions } = draft
  const shownProblem = problem ?? (attempted && 'problem' in built ? built.problem : null)

  /** The aim the engine would use with none chosen, so the matching button shows as chosen. */
  const usual = skill === undefined ? null : aimedAction({ id: 'usual', when: draftCondition(draft), then: { kind: 'skill', skillId: skill.skillId, level: 1 } }, data)
  const usualAim: Aim = usual?.kind === 'skill' && usual.target !== undefined ? usual.target : skill?.aims.length === 1 ? skill.aims[0]! : 'self'
  const aim = draft.aim === 'default' ? usualAim : draft.aim
  const allyLabel = allyAimText(draftCondition(draft), data, draft.skillId)
  const aims: { key: Aim; label: string }[] = [
    { key: 'self', label: 'Self' },
    { key: 'ally', label: allyLabel.charAt(0).toUpperCase() + allyLabel.slice(1) },
    { key: 'tank', label: 'Tank (most monsters on it)' },
    { key: 'enemy', label: 'Focus target' },
    { key: 'frontRow', label: 'Front row' },
    { key: 'backRow', label: 'Back row' }
  ]
  /** A row is of allies for a skill that can go at an ally, else of monsters. */
  const rowAt: 'ally' | 'enemy' = skill?.aims.includes('ally') === true ? 'ally' : 'enemy'

  return (
    <ScrollView style={{ maxHeight: Math.max(320, height * 0.72) }} keyboardShouldPersistTaps="handled" testID="rule-editor">
      <Text kind="label" tone="muted" style={styles.heading}>
        {conditions.length === 0 ? 'When — always (add a condition to narrow it)' : conditions.length === 1 ? 'When' : `When — ${draft.mode === 'all' ? 'all' : 'any one'} of these hold${draft.mode === 'all' ? '' : 's'}`}
      </Text>
      {conditions.length >= 2 ? (
        <View style={styles.modes}>
          <Button label="All of these" selected={draft.mode === 'all'} onPress={() => set({ mode: 'all' })} style={{ flex: 1 }} testID="mode-all" />
          <Button label="Any of these" selected={draft.mode === 'any'} onPress={() => set({ mode: 'any' })} style={{ flex: 1 }} testID="mode-any" />
        </View>
      ) : null}
      {conditions.map((condition, index) =>
        picking === index ? (
          <ConditionPicker
            key={index}
            character={character}
            initial={condition}
            onCancel={() => setPicking(null)}
            onDone={(next) => {
              set({ conditions: conditions.map((old, at) => (at === index ? next : old)) })
              setPicking(null)
            }}
          />
        ) : (
          <View key={index} style={styles.card}>
            <Pressable accessibilityRole="button" accessibilityLabel={`Change condition ${index + 1}`} onPress={() => setPicking(index)} style={styles.cardBody}>
              <Text kind="body">{capitalised(conditionPhrase(condition, data))}</Text>
            </Pressable>
            <Button label="×" minWidth={44} onPress={() => set({ conditions: conditions.filter((_, at) => at !== index) })} testID={`remove-condition-${index + 1}`} />
          </View>
        )
      )}
      {picking === 'new' ? (
        <ConditionPicker
          character={character}
          onCancel={() => setPicking(null)}
          onDone={(next) => {
            set({ conditions: [...conditions, next] })
            setPicking(null)
          }}
        />
      ) : picking === null && conditions.length < GROUP_SIZE ? (
        <Button label="+ Add a condition…" onPress={() => setPicking('new')} style={{ marginBottom: 8 }} testID="add-condition" />
      ) : null}

      <ChoiceRow title="Then" options={ACTION_CHOICES.map((choice) => ({ key: choice.kind, label: choice.label }))} value={draft.action} onChange={(action) => set({ action })} />
      {draft.action === 'skill' ? (
        <>
          {skill !== undefined ? (
            <View style={styles.chosen}>
              <SkillIcon aegisName={data.skill(skill.skillId)?.aegisName ?? ''} name={skill.name} />
              <Text kind="heading">{skill.name}</Text>
            </View>
          ) : null}
          <ChoiceRow
            title="Skill"
            options={skills.map((choice) => ({ key: choice.skillId, label: choice.name }))}
            value={draft.skillId}
            onChange={(skillId) => set({ skillId, level: skills.find((choice) => choice.skillId === skillId)?.learned ?? 1, aim: 'default' })}
            emptyText="No learned skill can be used by a rule yet."
          />
          {skill !== undefined ? (
            <>
              <Text kind="label" tone="muted">Level</Text>
              <View style={styles.numberLine}>
                <Stepper value={Math.min(draft.level, skill.learned)} step={1} min={1} max={skill.learned} onChange={(level) => set({ level })} testID="rule-level" />
                <Text kind="label" tone="muted">{`learned ${skill.learned}`}</Text>
              </View>
              <Text kind="label" tone="muted">On</Text>
              <View style={styles.aims}>
                {aims.map((one) => (
                  <Button
                    key={one.key}
                    label={one.label}
                    selected={aim === one.key}
                    disabled={!skill.aims.includes(one.key)}
                    onPress={() => set(one.key === 'frontRow' || one.key === 'backRow' ? { aim: one.key, rowAt } : { aim: one.key === usualAim ? 'default' : one.key })}
                    minWidth={64}
                    testID={`aim-${one.key}`}
                  />
                ))}
              </View>
            </>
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
      <Text kind="small" tone="muted" style={{ marginBottom: 6 }}>
        Skills &quot;not in this version&quot; and skills not learned yet are not offered. Targets that make no sense for the skill (an attack on an ally) are greyed out.
      </Text>
      {shownProblem !== null ? (
        <Text kind="small" tone="bad" style={{ marginBottom: 6 }}>
          {shownProblem}
        </Text>
      ) : null}
      <View style={styles.buttons}>
        <Button label="Cancel" onPress={onCancel} style={{ flex: 1 }} testID="cancel-rule" />
        <Button label="Save rule" disabled={picking !== null}
          onPress={() => {
            setAttempted(true)
            onSubmit()
          }} style={{ flex: 1 }} testID="submit-rule" />
      </View>
      {onDelete !== undefined && number !== null ? <Button label={`Delete rule ${number}`} onPress={onDelete} style={{ marginTop: 8 }} testID="delete-rule" /> : null}
    </ScrollView>
  )
}

const capitalised = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1)

const styles = StyleSheet.create({
  heading: { marginBottom: 4 },
  modes: { flexDirection: 'row', gap: 8, marginBottom: 6 },
  card: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: colors.panelBorder, borderRadius: 6, paddingLeft: 10, marginBottom: 6, backgroundColor: colors.ruleCard },
  cardBody: { flex: 1, minHeight: 44, justifyContent: 'center' },
  chosen: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  numberLine: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  aims: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginBottom: 8 },
  buttons: { flexDirection: 'row', gap: 8 }
})
