import { useRouter } from 'expo-router'
import { ListRow } from '../../ui/ListRow.tsx'
import { Window } from '../../ui/Window.tsx'

/** Rows that open the pages outside the tabs: the MVP boss timers, and refining and carding any piece. */
export function GameSection() {
  const router = useRouter()
  return (
    <Window title="Bosses and gear">
      <ListRow title="MVP bosses" subtitle="Timers, watch alerts, boss hunts" onPress={() => router.push('/bosses' as never)} testID="more-bosses" />
      <ListRow title="Refine" subtitle="Raise a piece's refine level; combine rough ore" onPress={() => router.push('/refine' as never)} testID="more-refine" />
      <ListRow title="Cards" subtitle="Slot cards into equipment" onPress={() => router.push('/cards' as never)} testID="more-cards" last />
    </Window>
  )
}
