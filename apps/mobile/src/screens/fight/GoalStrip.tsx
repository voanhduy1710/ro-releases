import type { Party } from '@ro-idle/game-core'
import { useRouter } from 'expo-router'
import { View } from 'react-native'
import { mapPlaceName } from '../../data/map-names.ts'
import { dispatch, useGame } from '../../store/use-game.ts'
import { Strip } from '../../ui/Strip.tsx'
import { spacing } from '../../ui/theme.ts'
import { showToast } from '../../ui/toast-store.ts'
import { useMapSheet } from './ActionRow.tsx'
import { goalOf, type Goal } from './goal-view.ts'
import { heldText } from './home-view.ts'

/** The route a goal's target opens; null for the map sheet. */
function goalRoute(goal: Goal): string | null {
  const target = goal.target
  if ('sheet' in target) return null
  if (target.tab === 'storage') return '/storage'
  return `/character?tab=${target.sub}&id=${target.characterId}`
}

/**
 * Phase 2 Task 2.5: one strip under the place line. A held party: why it waits, with Resume and Change map.
 * Otherwise the leader's next goal (guidance only, no reward); a tap goes where the goal points.
 */
export function GoalStrip({ party }: { party: Party }) {
  const partyId = party.id
  const router = useRouter()
  const map = useMapSheet()
  // Strings only, so the strip draws again when its words change and not on every tick.
  const held = useGame((store) => {
    const one = store.state.parties[partyId]
    return one === undefined ? null : heldText(one, mapPlaceName)
  })
  const goalJson = useGame((store) => {
    const one = store.state.parties[partyId]
    return one === undefined ? 'null' : JSON.stringify(goalOf(store.state, store.data, one, mapPlaceName))
  })
  const goal = JSON.parse(goalJson) as Goal | null

  let strip = null
  if (held !== null) {
    const resume = (): void => {
      const error = dispatch({ kind: 'resumeParty', partyId })
      if (error === null) showToast(`${party.name} sets out again.`, 'good')
      else showToast(error.message, 'bad')
    }
    strip = (
      <Strip
        tone="bad"
        text={held}
        testID="goal-strip"
        actions={[
          { label: 'Resume', onPress: resume, testID: 'goal-resume' },
          { label: 'Change map', onPress: () => map.open(partyId), testID: 'goal-change-map' }
        ]}
      />
    )
  } else if (goal !== null) {
    const go = (): void => {
      const route = goalRoute(goal)
      if (route === null) map.open(partyId)
      else router.push(route)
    }
    strip = <Strip tone="info" text={goal.progress === null ? goal.text : `${goal.text} · ${goal.progress}`} onPress={go} testID="goal-strip" />
  }
  // The sheet stays mounted even if the strip goes away while it is open (e.g. the goal is reached).
  return (
    <>
      {strip === null ? null : <View style={{ paddingHorizontal: spacing.md, paddingBottom: spacing.sm }}>{strip}</View>}
      {map.sheet}
    </>
  )
}
