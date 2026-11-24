import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import type { Character, RuleCondition } from '@ro-idle/game-core'
import { useGame } from '../../store/use-game.ts'
import { Button } from '../../ui/Button.tsx'
import { Text } from '../../ui/Text.tsx'
import { colors } from '../../ui/theme.ts'
import { ChoiceRow } from './ChoiceRow.tsx'
import {
  conditionChoices,
  conditionSkillChoices,
  CONDITION_CHOICES,
  defaultCondition,
  ELEMENT_CHOICES,
  RACE_CHOICES,
  SIZE_CHOICES,
  statusChoices,
  targetStatusChoices,
  type ConditionChoice
} from './rule-draft.ts'
import { conditionPhrase, statusText } from './rule-text.ts'
import { Stepper } from './Stepper.tsx'

interface Props {
  character: Character
  /** The condition being changed; left out to make a new one. */
  initial?: RuleCondition
  onDone: (condition: RuleCondition) => void
  onCancel: () => void
}

/** Picks one condition and its value: the kind as a row of buttons, then a stepper or a second row for its value. */
export function ConditionPicker({ character, initial, onDone, onCancel }: Props) {
  const data = useGame((store) => store.data)
  const [value, setValue] = useState<RuleCondition | null>(initial ?? null)
  const choices = conditionChoices(character, data)
  const choice = value === null ? undefined : CONDITION_CHOICES.find((one) => one.kind === value.kind)
  const pick = (kind: ConditionChoice['kind']): void => setValue(defaultCondition(kind, character, data))
  const set = (change: Record<string, unknown>): void => setValue({ ...value, ...change } as RuleCondition)

  return (
    <View style={styles.box} testID="condition-picker">
      <ChoiceRow title="Condition" options={choices.map((one) => ({ key: one.kind, label: one.label }))} value={(value?.kind ?? null) as ConditionChoice['kind'] | null} onChange={pick} />
      {value !== null && choice !== undefined ? <ValueField character={character} value={value} field={choice.field} set={set} /> : null}
      {value !== null ? (
        <Text kind="small" tone="muted" style={{ marginBottom: 6 }}>
          {`When ${conditionPhrase(value, data)}`}
        </Text>
      ) : null}
      <View style={styles.buttons}>
        <Button label="Cancel" onPress={onCancel} style={{ flex: 1 }} testID="condition-cancel" />
        <Button label={initial === undefined ? 'Add condition' : 'Change condition'} disabled={value === null} onPress={() => value !== null && onDone(value)} style={{ flex: 1 }} testID="condition-done" />
      </View>
    </View>
  )
}

function ValueField({ character, value, field, set }: { character: Character; value: RuleCondition; field: ConditionChoice['field']; set: (change: Record<string, unknown>) => void }) {
  const data = useGame((store) => store.data)
  switch (field) {
    case 'percent':
      return (
        <View style={styles.numberLine}>
          <Stepper value={'percent' in value ? value.percent : 30} step={5} min={5} max={100} onChange={(percent) => set({ percent })} testID="condition-number" />
          <Text kind="label" tone="muted">percent</Text>
        </View>
      )
    case 'count':
      return (
        <View style={styles.numberLine}>
          <Stepper value={'count' in value ? value.count : 1} step={1} min={1} max={value.kind === 'spheresAtLeast' ? 15 : 12} onChange={(count) => set({ count })} testID="condition-number" />
          <Text kind="label" tone="muted">{value.kind === 'spheresAtLeast' ? 'spheres' : 'monsters'}</Text>
        </View>
      )
    case 'selfStatus':
    case 'allyStatus':
    case 'targetStatus': {
      const names = field === 'targetStatus' ? targetStatusChoices(character, data) : statusChoices(character, data)
      return (
        <ChoiceRow
          title="Status"
          options={names.map((name) => ({ key: name, label: statusText(name) }))}
          value={'status' in value ? value.status : null}
          onChange={(status) => set({ status })}
          emptyText="No learned skill gives a status to check."
        />
      )
    }
    case 'race':
      return <ChoiceRow title="Race" options={RACE_CHOICES.map((race) => ({ key: race, label: race }))} value={'race' in value ? value.race : null} onChange={(race) => set({ race })} />
    case 'element':
      return <ChoiceRow title="Element" options={ELEMENT_CHOICES.map((element) => ({ key: element, label: element }))} value={'element' in value ? value.element : null} onChange={(element) => set({ element })} />
    case 'size':
      return <ChoiceRow title="Size" options={SIZE_CHOICES.map((size) => ({ key: size, label: size }))} value={'size' in value ? value.size : null} onChange={(size) => set({ size })} />
    case 'skill': {
      const kind = value.kind as 'inCombo' | 'zoneAbsent' | 'partnerAvailable'
      const skills = conditionSkillChoices(kind, character, data)
      return <ChoiceRow title="Skill" options={skills.map((one) => ({ key: one.skillId, label: one.name }))} value={'skillId' in value ? value.skillId : null} onChange={(skillId) => set({ skillId })} />
    }
    case 'none':
      return null
  }
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderColor: colors.panelBorder, borderRadius: 6, padding: 8, marginBottom: 6, backgroundColor: colors.buttonFlat },
  numberLine: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  buttons: { flexDirection: 'row', gap: 8 }
})
