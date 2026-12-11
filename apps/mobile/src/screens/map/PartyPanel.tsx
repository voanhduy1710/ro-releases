import { placeOf } from '@ro-idle/game-core'
import { partyLabel } from '../party/party-rows.ts'
import { mapPlaceName } from '../../data/map-names.ts'
import { Text } from '../../ui/Text.tsx'
import { Window } from '../../ui/Window.tsx'
import { bannerOf } from '../fight/banner-text.ts'
import { useGame } from '../../store/use-game.ts'

/**
 * The party's name, size and place, and what it is doing now (the same words as the Fight banner). Strings and
 * numbers only, so it draws again when its words change, not on every blow.
 */
export function PartyPanel({ partyId }: { partyId: string }) {
  const name = useGame((store) => partyLabel(store.state.parties[partyId]))
  const memberCount = useGame((store) => store.state.parties[partyId]?.members.length ?? 0)
  const town = useGame((store) => store.state.parties[partyId]?.town ?? '')
  const targetMap = useGame((store) => store.state.parties[partyId]?.targetMap ?? null)
  const doing = useGame((store) => {
    const current = store.state.parties[partyId]
    return current === undefined ? '' : bannerOf({ party: current, clockMs: store.state.clockMs, mapName: mapPlaceName, missingShare: 0 }).title
  })
  const place = useGame((store) => {
    const current = store.state.parties[partyId]
    return current === undefined ? '' : mapPlaceName(placeOf(current, store.state.clockMs))
  })
  const members = memberCount === 1 ? '1 member' : `${memberCount} members`
  return (
    <Window title={name}>
      <Text kind="small" tone="muted">
        {members} · at {place} · home town {mapPlaceName(town)}
      </Text>
      <Text kind="small" tone="muted">
        {targetMap === null ? 'No map chosen yet' : `Farming ${mapPlaceName(targetMap)}`}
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
