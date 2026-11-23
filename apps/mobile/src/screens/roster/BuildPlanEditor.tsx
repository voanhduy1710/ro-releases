import { buildPlanPreset, buildPlanPresetIds, buildPlanPresets, type BuildPlan } from '@ro-idle/game-core'
import { useState } from 'react'
import { View } from 'react-native'
import { getGameData } from '../../data/game-data.ts'
import { useGame } from '../../store/use-game.ts'
import { Button } from '../../ui/Button.tsx'
import { ListRow } from '../../ui/ListRow.tsx'
import { Scroller } from '../../ui/Scroller.tsx'
import { Tabs } from '../../ui/Tabs.tsx'
import { Text } from '../../ui/Text.tsx'
import { characterIds } from '../party/party-rows.ts'
import { NoteLine, useSend } from '../party/use-send.tsx'
import { moveStep, presetOfPlan, removeStep, stepRows, type StepRow } from './plan-steps.ts'

const data = getGameData()

type Page = 'steps' | 'presets' | 'copy'
const PAGES: { key: Page; label: string }[] = [
  { key: 'steps', label: 'Steps' },
  { key: 'presets', label: 'Presets' },
  { key: 'copy', label: 'Copy from' }
]

/** One step: its text (greyed when reached) and the buttons that move it or take it out. */
function StepLine({ row, count, onChange }: { row: StepRow; count: number; onChange: (edit: 'up' | 'down' | 'remove') => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44 }} testID={`step-${row.key}`}>
      <Text tone={row.done ? 'muted' : 'normal'} style={{ flex: 1 }} numberOfLines={1}>
        {`${row.index + 1}. ${row.text}${row.done ? ' ✓' : ''}`}
      </Text>
      <Button label="▲" minWidth={44} disabled={row.index === 0} onPress={() => onChange('up')} testID={`up-${row.key}`} />
      <Button label="▼" minWidth={44} disabled={row.index === count - 1} onPress={() => onChange('down')} testID={`down-${row.key}`} />
      <Button label="✕" minWidth={44} onPress={() => onChange('remove')} testID={`remove-${row.key}`} />
    </View>
  )
}

/**
 * Stage 4 Task 9: a character's build plan - the stat steps and the skill steps in the order points are spent
 * (move a step, take it out), a preset to start over from, and "copy from" another character's plan. Each change is
 * one `setBuildPlan` (or `copyBuildPlan`); the engine spends the points waiting at once.
 */
export function BuildPlanEditor({ characterId }: { characterId: string }) {
  const character = useGame((store) => store.state.characters[characterId])
  const othersKey = useGame((store) =>
    characterIds(store.state)
      .filter((id) => id !== characterId)
      .map((id) => `${id}\u0001${store.state.characters[id]?.name ?? id}`)
      .join('\u0002')
  )
  const others = othersKey === '' ? [] : othersKey.split('\u0002').map((one) => one.split('\u0001') as [string, string])
  const [page, setPage] = useState<Page>('steps')
  const { note, send } = useSend()
  if (character === undefined) return null
  const plan = character.buildPlan
  const rows = stepRows(plan, character, data)
  const preset = presetOfPlan(plan)
  const setPlan = (next: BuildPlan, success?: string): void => {
    if (next !== plan) send({ kind: 'setBuildPlan', characterId, plan: next }, success)
  }
  const edit = (row: StepRow, how: 'up' | 'down' | 'remove'): void => {
    if (how === 'remove') setPlan(removeStep(plan, row.list, row.index))
    else setPlan(moveStep(plan, row.list, row.index, how === 'up' ? -1 : 1))
  }

  return (
    <View style={{ gap: 4, maxHeight: 460 }}>
      <Tabs tabs={PAGES} activeKey={page} onSelect={(key) => setPage(key as Page)} />
      <Text kind="small" tone="muted">
        {preset === null ? 'A plan of its own.' : `Preset: ${buildPlanPresets[preset].name}.`} Points left: {character.statPoints} stat, {character.skillPoints} skill.
      </Text>
      <NoteLine note={note} />
      <Scroller style={{ flexGrow: 0, flexShrink: 1, flexBasis: 'auto', maxHeight: 360 }}>
        {page === 'steps' ? (
          <View>
            <Text kind="heading">Stats</Text>
            {plan.stats.length === 0 ? <Text tone="muted">No stat step.</Text> : null}
            {rows
              .filter((row) => row.list === 'stats')
              .map((row) => (
                <StepLine key={row.key} row={row} count={plan.stats.length} onChange={(how) => edit(row, how)} />
              ))}
            <Text kind="heading" style={{ marginTop: 6 }}>
              Skills
            </Text>
            {plan.skills.length === 0 ? <Text tone="muted">No skill step.</Text> : null}
            {rows
              .filter((row) => row.list === 'skills')
              .map((row) => (
                <StepLine key={row.key} row={row} count={plan.skills.length} onChange={(how) => edit(row, how)} />
              ))}
          </View>
        ) : null}
        {page === 'presets'
          ? buildPlanPresetIds.map((id, index) => (
              <ListRow
                key={id}
                testID={`plan-preset-${id}`}
                title={buildPlanPresets[id].name}
                subtitle={buildPlanPresets[id].description}
                selected={preset === id}
                last={index === buildPlanPresetIds.length - 1}
                onPress={() => {
                  const next = buildPlanPreset(id)
                  if (next !== undefined) setPlan(next, `Now on ${buildPlanPresets[id].name}.`)
                }}
              />
            ))
          : null}
        {page === 'copy' ? (
          others.length === 0 ? (
            <Text tone="muted">No other character to copy from.</Text>
          ) : (
            others.map(([id, name], index) => (
              <ListRow
                key={id}
                testID={`copy-from-${id}`}
                title={name}
                subtitle="Copy both lists of this character's plan"
                last={index === others.length - 1}
                onPress={() => send({ kind: 'copyBuildPlan', fromCharacterId: id, toCharacterId: characterId }, `Copied ${name}'s plan.`)}
              />
            ))
          )
        ) : null}
      </Scroller>
    </View>
  )
}
