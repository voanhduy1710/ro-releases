import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { buildPlanPresets, type BuildPlan, type Character } from '@ro-idle/game-core'
import { Sheet } from '../../ui/Sheet.tsx'
import { Strip } from '../../ui/Strip.tsx'
import { spacing } from '../../ui/theme.ts'
import { BuildPlanEditor } from '../roster/BuildPlanEditor.tsx'
import { presetOfPlan } from '../roster/plan-steps.ts'
import { unspentPoints } from './points-view.ts'
import { SpendSheet } from './SpendSheet.tsx'

/** The plan as the card names it: null for an empty plan, the preset's name when it is one, else "your own". */
export function planName(plan: BuildPlan): string | null {
  if (plan.stats.length === 0 && plan.skills.length === 0) return null
  const preset = presetOfPlan(plan)
  return preset === null ? 'your own' : buildPlanPresets[preset].name
}

/**
 * What wants the player on the Status tab: the status points waiting ("Spend" opens the Spend sheet) and, beside
 * them, the build plan ("Set a plan" / "Edit" opens the plan editor in a sheet). Nothing at all with no points and a
 * plan set.
 */
export function AttentionCard({ character }: { character: Character }) {
  const [sheet, setSheet] = useState<'spend' | 'plan' | null>(null)
  const points = unspentPoints(character).status
  const name = planName(character.buildPlan)
  const close = (): void => setSheet(null)
  const showCard = points > 0 || name === null
  return (
    <>
      {showCard ? (
        <View style={styles.card} testID="attention-card">
          {points > 0 ? (
            <Strip
              tone="info"
              text={`${points} status point${points === 1 ? '' : 's'} to spend`}
              actions={[{ label: 'Spend', onPress: () => setSheet('spend'), testID: 'attention-spend' }]}
            />
          ) : null}
          <Strip
            tone="info"
            text={`Build plan: ${name ?? 'none'}`}
            actions={[{ label: name === null ? 'Set a plan' : 'Edit', onPress: () => setSheet('plan'), testID: 'attention-plan' }]}
          />
        </View>
      ) : null}
      <SpendSheet characterId={character.id} visible={sheet === 'spend'} onClose={close} />
      <Sheet visible={sheet === 'plan'} title={`Build plan · ${character.name}`} onRequestClose={close} height="full" testID="plan-sheet">
        <BuildPlanEditor characterId={character.id} />
      </Sheet>
    </>
  )
}

const styles = StyleSheet.create({
  card: { gap: spacing.md, marginBottom: spacing.md }
})
