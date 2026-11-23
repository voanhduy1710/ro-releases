import { placeOf, type Party } from '@ro-idle/game-core'
import { mapDisplayName } from '../../data/map-names.ts'
import { Text } from '../../ui/Text.tsx'
import { Window } from '../../ui/Window.tsx'
import { bannerOf } from '../fight/banner-text.ts'
import { useGame } from '../../store/use-game.ts'

/** The party's name, size and place, and what it is doing now (the same words as the Fight banner). */
export function PartyPanel({ party }: { party: Party }) {
  const doing = useGame((store) => {
    const current = store.state.parties[party.id]
    return current === undefined ? '' : bannerOf({ party: current, clockMs: store.state.clockMs, mapName: mapDisplayName, missingShare: 0 }).title
  })
  const place = useGame((store) => {
    const current = store.state.parties[party.id]
    return current === undefined ? '' : mapDisplayName(placeOf(current, store.state.clockMs))
  })
  const members = party.members.length === 1 ? '1 member' : `${party.members.length} members`
  return (
    <Window title={party.name}>
      <Text kind="small" tone="muted">
        {members} · at {place} · home town {mapDisplayName(party.town)}
      </Text>
      <Text kind="small" tone="muted">
        {party.targetMap === null ? 'No map chosen yet' : `Farming ${mapDisplayName(party.targetMap)}`}
      </Text>
      <Text kind="heading" style={{ marginTop: 2 }}>
        {doing}
      </Text>
      <Text kind="small" tone="muted" style={{ marginTop: 4 }}>
        Trip time is 2 minutes for every map on the way. The party rests in town first and buys potions.
      </Text>
    </Window>
  )
}
