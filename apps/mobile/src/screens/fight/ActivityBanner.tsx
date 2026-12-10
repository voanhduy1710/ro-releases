import type { Party } from '@ro-idle/game-core'
import { StyleSheet, View } from 'react-native'
import { mapDisplayName } from '../../data/map-names.ts'
import type { GameStore } from '../../store/game-store.ts'
import { useGame } from '../../store/use-game.ts'
import { Text } from '../../ui/Text.tsx'
import { colors } from '../../ui/theme.ts'
import { type Banner, bannerOf } from './banner-text.ts'
import { maximaOf } from './maxima.ts'

/** The largest share of HP or SP a member of the party lacks; between fights, which is when it is asked, it is exact. */
function missingShare(party: Party, store: GameStore): number {
  let worst = 0
  for (const id of party.members) {
    const character = store.state.characters[id]
    if (character === undefined) continue
    const maxima = maximaOf(character, store.state, store.data)
    worst = Math.max(worst, 1 - character.hp / maxima.maxHp, 1 - character.sp / maxima.maxSp)
  }
  return worst
}

function bannerFor(partyId: string, store: GameStore): Banner {
  const party = store.state.parties[partyId]
  if (party === undefined) return { title: '', detail: '' }
  const share = party.activity.kind === 'resting' ? missingShare(party, store) : 0
  return bannerOf({ party, clockMs: store.state.clockMs, mapName: mapDisplayName, missingShare: share })
}

/** What the party is doing now: fighting, resting with the seconds left, travelling to X with the time left. */
export function ActivityBanner({ partyId }: { partyId: string }) {
  // Two strings are read, so the banner draws again when a second goes by and not on every frame.
  const title = useGame((store) => bannerFor(partyId, store).title)
  const detail = useGame((store) => bannerFor(partyId, store).detail)
  return (
    <View style={styles.banner}>
      <Text kind="heading" numberOfLines={3} style={styles.title}>
        {title}
      </Text>
      {detail === '' ? null : (
        <Text kind="small" tone="muted" numberOfLines={2} style={styles.detail}>
          {detail}
        </Text>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  banner: {
    minHeight: 34,
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginHorizontal: 4,
    backgroundColor: colors.panel,
    borderWidth: 2,
    borderColor: colors.banner
  },
  title: { flexShrink: 1, textAlign: 'center' },
  detail: { flexShrink: 1, textAlign: 'center' }
})
