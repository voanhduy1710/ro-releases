import { useEffect } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import type { Character } from '@ro-idle/game-core'
import { assetIndex } from '../../data/asset-index.ts'
import { useGame } from '../../store/use-game.ts'
import { Popup, type PopupButton } from '../../ui/Popup.tsx'
import { SkillIcon } from '../../ui/SkillIcon.tsx'
import { Text } from '../../ui/Text.tsx'
import { colors } from '../../ui/theme.ts'
import { NeedChips } from './NeedChips.tsx'
import { NoticeLine, useNotice } from './notice.tsx'
import type { SkillRow } from './skill-rows.ts'
import { descriptionLines, detailSubtitle, levelCost, rulesUsing } from './skill-tiers.ts'

interface Props {
  character: Character
  row: SkillRow | undefined
  onClose: () => void
}

/** One skill: what it is, the cost now and at the next level, what it needs, the rules that use it, and Learn. */
export function SkillDetailPopup({ character, row, onClose }: Props) {
  const data = useGame((store) => store.data)
  const { send, say } = useNotice()
  // A refusal belongs to the skill it was for: opening or changing the skill starts without one.
  const shownSkill = row?.skillId
  useEffect(() => say(null), [shownSkill, say])
  const skill = row === undefined ? undefined : data.skill(row.skillId)
  const next = row === undefined ? 0 : row.level + 1
  const atMax = row !== undefined && row.level >= row.maxLevel
  const rules = row === undefined ? [] : rulesUsing(character, row.skillId, data)
  const description = row === undefined ? [] : descriptionLines(assetIndex.skillDescription(row.aegisName), row.level, atMax ? 0 : next)
  const buttons: PopupButton[] = [{ label: 'Close', onPress: onClose }]
  if (row !== undefined && !row.notInVersion && !atMax) {
    buttons.push({
      label: `Learn level ${next} (1 point)`,
      onPress: () => void send({ kind: 'learnSkill', characterId: character.id, skillId: row.skillId }),
      disabled: !row.canLearn
    })
  }
  return (
    <Popup visible={row !== undefined} title={row?.name ?? 'Skill'} onRequestClose={onClose} buttons={buttons}>
      {row === undefined || skill === undefined ? null : (
        <View style={{ gap: 6 }}>
          <View style={styles.head}>
            <SkillIcon aegisName={row.aegisName} name={row.name} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text kind="heading">{row.name}</Text>
              <Text kind="small" tone="muted">
                {detailSubtitle(skill, data.job(row.fromJob)?.displayName ?? row.fromJob)}
              </Text>
            </View>
          </View>
          {description.length > 0 ? (
            <ScrollView style={styles.description} testID="skill-description">
              {description.map((line, index) => (
                <Text key={index} kind="small">
                  {line}
                </Text>
              ))}
            </ScrollView>
          ) : null}
          {row.notInVersion ? (
            <Text kind="body" tone="muted">
              Not in this version.
            </Text>
          ) : null}
          {row.level > 0 ? (
            <View style={styles.level}>
              <Text kind="body">{`Level ${row.level} (now)`}</Text>
              <Text kind="small" tone="muted">
                {row.passive ? '' : levelCost(skill, row.level)}
              </Text>
            </View>
          ) : null}
          {atMax ? null : (
            <View style={styles.level}>
              <Text kind="body">{`Level ${next} (next)`}</Text>
              <Text kind="small" tone="muted">
                {row.passive ? '' : levelCost(skill, next)}
              </Text>
            </View>
          )}
          {row.needs.length > 0 ? (
            <>
              <Text kind="label" tone="muted">
                Needs
              </Text>
              <NeedChips needs={row.needs} />
            </>
          ) : null}
          {row.why !== null && !row.notInVersion ? (
            <Text kind="small" tone="muted">
              {row.why}
            </Text>
          ) : null}
          {rules.length > 0 ? (
            <>
              <Text kind="label" tone="muted">
                Used by rules
              </Text>
              {rules.map(line => (
                <Text key={line} kind="small">
                  {line}
                </Text>
              ))}
            </>
          ) : null}
          <NoticeLine />
        </View>
      )}
    </Popup>
  )
}

const styles = StyleSheet.create({
  description: { maxHeight: 180 },
  head: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  level: { flexDirection: 'row', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 4 }
})
