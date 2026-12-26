import { memo } from 'react'
import { View } from 'react-native'
import { useStore } from 'zustand'
import { saveStatus } from '../../save/save-status.ts'
import { notSavedText } from '../../save/when-text.ts'
import { useOpenMore } from '../../ui/more-target.ts'
import { Strip } from '../../ui/Strip.tsx'
import { spacing } from '../../ui/theme.ts'

/**
 * While the game cannot be saved on this device: since when, on the page the player looks at. It leads to Save in More,
 * where the reason and Export are, and goes away with the next save that works.
 */
export const NotSavedStrip = memo(function NotSavedStrip() {
  return useStore(saveStatus, (status) => status.lastProblem !== null) ? <Line /> : null
})

function Line() {
  // The whole status: each failed save draws the line again, so that "yesterday" is right after midnight.
  const { lastSavedAtWallMs } = useStore(saveStatus)
  const openMore = useOpenMore()
  return (
    <View style={{ paddingHorizontal: spacing.md, paddingVertical: spacing.sm }}>
      <Strip tone="bad" text={notSavedText(lastSavedAtWallMs, Date.now())} onPress={() => openMore('save')} testID="not-saved" />
    </View>
  )
}
