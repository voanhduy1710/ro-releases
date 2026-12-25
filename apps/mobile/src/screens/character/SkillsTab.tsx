import { useEffect, useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import type { Character } from '@ro-idle/game-core'
import { useGame } from '../../store/use-game.ts'
import { Button } from '../../ui/Button.tsx'
import { SkillIcon } from '../../ui/SkillIcon.tsx'
import { Text } from '../../ui/Text.tsx'
import { Window } from '../../ui/Window.tsx'
import { Tabs } from '../../ui/Tabs.tsx'
import { colors } from '../../ui/theme.ts'
import { ConfirmPopup } from './ConfirmPopup.tsx'
import { NeedChips } from './NeedChips.tsx'
import { SkillDetailPopup } from './SkillDetailPopup.tsx'
import { useNotice } from './notice.tsx'
import { skillRows } from './skill-rows.ts'
import { defaultTier, skillTiers } from './skill-tiers.ts'

/** Skill tree: a list per job tier with tabs, prerequisite chips, level and a + where the engine allows a point. */
export function SkillsTab({ character }: { character: Character }) {
  const data = useGame((store) => store.data)
  const { send } = useNotice()
  const [confirmReset, setConfirmReset] = useState(false)
  const tiers = skillTiers(character, data)
  const [picked, setPicked] = useState<string | null>(null)
  const [detailId, setDetailId] = useState<number | null>(null)
  // Another character on the same tab starts on its own tier, with no detail or reset question open (review L6). A
  // safety net: CharacterScreen keys the tab body by the character id, so today the tab remounts anyway (batch L-6).
  useEffect(() => {
    setPicked(null)
    setDetailId(null)
    setConfirmReset(false)
  }, [character.id])
  const active = picked !== null && tiers.some(tab => tab.key === picked) ? picked : defaultTier(character, tiers)
  const all = skillRows(character, data)
  const rows = all.filter(row => row.fromJob === active)
  const detail = detailId === null ? undefined : all.find(row => row.skillId === detailId)
  const job = data.job(character.job)
  const plan = character.buildPlan.skills.length > 0 ? 'the build plan spends points at each level up' : 'spend the points yourself'
  const points = character.skillPoints
  return (
    <>
      <Window title="Skill tree">
        <View style={styles.top}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text kind="heading">{`${points} skill ${points === 1 ? 'point' : 'points'}`}</Text>
            <Text kind="small" tone="muted">
              {`${job?.displayName ?? character.job} · job level ${character.jobLevel} / ${job?.maxJobLevel ?? '?'} · ${plan}`}
            </Text>
          </View>
          <Button label="Reset (free)" onPress={() => setConfirmReset(true)} minWidth={110} testID="reset-skills" />
        </View>
        <Tabs tabs={tiers} activeKey={active} onSelect={setPicked} variant="b" />
        {rows.length === 0 ? (
          <Text kind="body" tone="muted">
            This job has no skills yet.
          </Text>
        ) : null}
        {rows.map((row, index) => (
          <View key={row.skillId} style={[styles.row, index < rows.length - 1 && styles.line, row.dimmed && { opacity: 0.55 }]}>
            <SkillIcon aegisName={row.aegisName} name={row.name} />
            <Pressable accessibilityRole="button" accessibilityLabel={`Details: ${row.name}`} onPress={() => setDetailId(row.skillId)} style={{ flex: 1, minWidth: 0 }}>
              <Text kind="heading" numberOfLines={2}>
                {row.name}
                {row.passive ? '  Passive' : ''}
              </Text>
              {row.needs.length > 0 ? <NeedChips needs={row.needs} /> : null}
              {row.notInVersion ? (
                <Text kind="small" tone="muted">
                  {row.why}
                </Text>
              ) : row.quest && row.level === 0 ? (
                <Text kind="small" tone="muted">
                  Quest skill: learned with a skill quest
                </Text>
              ) : null}
            </Pressable>
            <Text kind="number">{`${row.level} / ${row.maxLevel}`}</Text>
            {row.notInVersion ? null : (
              <Button
                label="+"
                minWidth={52}
                disabled={!row.canLearn}
                onPress={() => void send({ kind: 'learnSkill', characterId: character.id, skillId: row.skillId })}
                testID={`learn-${row.skillId}`}
              />
            )}
          </View>
        ))}
        <Text kind="small" tone="muted" style={{ marginTop: 8 }}>
          Green: prerequisite met. Red: still needed. Grey: not in this version, so not needed. Tap a skill for its levels and what it does. Skills marked "Not in this version" cannot be learned or used in rules.
        </Text>
      </Window>
      <SkillDetailPopup character={character} row={detail} onClose={() => setDetailId(null)} />
      <ConfirmPopup
        visible={confirmReset}
        title="Reset skills"
        text="Every skill learned with skill points is forgotten and the points come back to spend again. It costs nothing."
        confirmLabel="Reset"
        onCancel={() => setConfirmReset(false)}
        onConfirm={() => {
          if (send({ kind: 'resetSkills', characterId: character.id })) setConfirmReset(false)
        }}
      />
    </>
  )
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingBottom: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 56, paddingVertical: 4 },
  line: { borderBottomWidth: 1, borderBottomColor: colors.line }
})
