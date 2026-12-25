import { StyleSheet, View } from 'react-native'
import { Text } from '../../ui/Text.tsx'
import { colors } from '../../ui/theme.ts'
import type { SkillNeed } from './skill-rows.ts'

/** Prerequisite chips: green when the character has it, red when still needed, grey when this version does not ask for it. */
export function NeedChips({ needs }: { needs: SkillNeed[] }) {
  return (
    <View style={styles.wrap}>
      {needs.map(need => (
        <View key={need.skillId} style={[styles.chip, need.notNeeded && styles.long, { backgroundColor: need.notNeeded ? colors.needNone : need.met ? colors.needMet : colors.needUnmet }]}>
          <Text kind="small" style={{ color: need.notNeeded ? colors.muted : need.met ? colors.good : colors.bad }}>
            {need.text}
          </Text>
        </View>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 2 },
  chip: { paddingHorizontal: 6, paddingVertical: 1, borderRadius: 9 },
  long: { maxWidth: '100%' }
})
