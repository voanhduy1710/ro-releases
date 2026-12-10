import { useRouter } from 'expo-router'
import { memo, useState } from 'react'
import { View } from 'react-native'
import { mapPlaceName } from '../../data/map-names.ts'
import { dispatch, gameStore, useGame } from '../../store/use-game.ts'
import { Strip } from '../../ui/Strip.tsx'
import { spacing } from '../../ui/theme.ts'
import { showToast } from '../../ui/toast-store.ts'
import { characterRoute, useMapSheet } from './ActionRow.tsx'
import { createGoalCache, goalOf, type Goal } from './goal-view.ts'
import { heldText, resumeText } from './home-view.ts'

/** Joins a strip's words into one string for a selector (so the strip draws again only when they change). */
const SEP = '\u0001'

/** The route a goal's target opens; null for the map sheet. */
function goalRoute(goal: Goal): string | null {
  const target = goal.target
  if ('sheet' in target) return null
  if (target.tab === 'storage') return '/storage'
  return characterRoute(target.sub, target.characterId)
}

/**
 * Phase 2 Task 2.5: one strip under the place line. A held party: why it waits, with Resume and Change map.
 * Otherwise the leader's next goal (guidance only, no reward); a tap goes where the goal points. Memoised on
 * `partyId`, and its selectors return strings, so the fight's ticks do not draw it again; the handlers read the
 * party afresh from the store.
 */
export const GoalStrip = memo(function GoalStrip({ partyId }: { partyId: string }) {
  const router = useRouter()
  const map = useMapSheet()
  const held = useGame((store) => {
    const one = store.state.parties[partyId]
    const words = one === undefined ? null : heldText(one, mapPlaceName)
    return words === null ? '' : `${words.text}${SEP}${words.detail}`
  })
  // The selector runs on every store write; the cache works the goal out again only when its inputs change.
  const [goalFor] = useState(createGoalCache)
  const goalLine = useGame((store) => {
    const one = store.state.parties[partyId]
    const goal = one === undefined ? null : goalFor(store.state, store.data, one)
    return goal === null ? '' : goal.progress === null ? goal.text : `${goal.text} · ${goal.progress}`
  })

  let strip = null
  if (held !== '') {
    const [text = '', detail = ''] = held.split(SEP)
    const resume = (): void => {
      const error = dispatch({ kind: 'resumeParty', partyId })
      const party = gameStore.getState().state.parties[partyId]
      if (error !== null) showToast(error.message, 'bad')
      else if (party !== undefined) showToast(resumeText(party, mapPlaceName), 'good')
    }
    strip = (
      <Strip
        tone="bad"
        text={text}
        detail={detail}
        testID="goal-strip"
        actions={[
          { label: 'Resume', onPress: resume, testID: 'goal-resume' },
          { label: 'Change map', onPress: () => map.open(partyId), testID: 'goal-change-map' }
        ]}
      />
    )
  } else if (goalLine !== '') {
    const go = (): void => {
      const { state, data } = gameStore.getState()
      const party = state.parties[partyId]
      const goal = party === undefined ? null : goalOf(state, data, party)
      if (goal === null) return
      const route = goalRoute(goal)
      if (route === null) map.open(partyId)
      else router.push(route)
    }
    strip = <Strip tone="info" text={goalLine} onPress={go} testID="goal-strip" />
  }
  // The sheet stays mounted even if the strip goes away while it is open (e.g. the goal is reached).
  return (
    <>
      {strip === null ? null : <View style={{ paddingHorizontal: spacing.md, paddingBottom: spacing.sm }}>{strip}</View>}
      {map.sheet}
    </>
  )
})
