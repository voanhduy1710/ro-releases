import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import type { Character } from '@ro-idle/game-core'
import { useGame } from '../../store/use-game.ts'
import { Button } from '../../ui/Button.tsx'
import { SkillIcon } from '../../ui/SkillIcon.tsx'
import { Text } from '../../ui/Text.tsx'
import { Window } from '../../ui/Window.tsx'
import { colors } from '../../ui/theme.ts'
import { ConfirmPopup } from './ConfirmPopup.tsx'
import { useNotice } from './notice.tsx'
import { skillRows } from './skill-rows.ts'

/** Skills: the job's tree with level and maximum, a + where the engine allows a point, and the reason where it does not. */
export function SkillsTab({ character }: { character: Character }) {
  const data = useGame((store) => store.data)
  const { send } = useNotice()
  const [confirmReset, setConfirmReset] = useState(false)
  const rows = skillRows(character, data)
  return (
    <>
      <Window title="Skills">
        <View style={styles.points}>
          <Text kind="body">Skill points</Text>
          <Text kind="heading">{character.skillPoints}</Text>
        </View>
        {rows.length === 0 ? (
          <Text kind="body" tone="muted">
            This job has no skills yet.
          </Text>
        ) : null}
        {rows.map((row, index) => (
          <View key={row.skillId} style={[styles.row, index < rows.length - 1 && styles.line, row.dimmed && { opacity: 0.55 }]}>
            <SkillIcon aegisName={row.aegisName} name={row.name} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text kind="heading" numberOfLines={2}>
                {row.name}
              </Text>
              {row.why !== null ? (
                <Text kind="small" tone="muted">
                  {row.why}
                </Text>
              ) : null}
            </View>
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
        <View style={{ marginTop: 10, alignItems: 'flex-start' }}>
          <Button label="Reset skills" onPress={() => setConfirmReset(true)} minWidth={120} testID="reset-skills" />
        </View>
      </Window>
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
  points: { flexDirection: 'row', justifyContent: 'space-between', paddingBottom: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 56, paddingVertical: 4 },
  line: { borderBottomWidth: 1, borderBottomColor: colors.line }
})
