import type { PartyId } from '@ro-idle/game-core'
import { useState, type ReactNode } from 'react'
import { gameStore } from '../../store/use-game.ts'
import { Popup } from '../../ui/Popup.tsx'
import { Text } from '../../ui/Text.tsx'
import { fightsEndedBy } from './party-rows.ts'

interface Pending {
  characterId: string
  fights: string[]
  then: () => void
}

/**
 * Moving a character (`assignToParty`) ends the running fight of its party and of the target with no reward. `ask`
 * runs `then` at once when no fight is on, and otherwise first asks, naming the fights. `popup` is to be rendered by
 * the screen.
 */
export function useMoveConfirm(): { ask: (characterId: string, partyId: PartyId | null, then: () => void) => void; popup: ReactNode } {
  const [pending, setPending] = useState<Pending | null>(null)
  const ask = (characterId: string, partyId: PartyId | null, then: () => void): void => {
    const fights = fightsEndedBy(gameStore.getState().state, characterId, partyId)
    if (fights.length === 0) then()
    else setPending({ characterId, fights, then })
  }
  const name = pending === null ? '' : (gameStore.getState().state.characters[pending.characterId]?.name ?? pending.characterId)
  const popup = (
    <Popup
      visible={pending !== null}
      title="End the fight?"
      onRequestClose={() => setPending(null)}
      buttons={[
        { label: 'Cancel', onPress: () => setPending(null) },
        {
          label: 'Move',
          onPress: () => {
            const run = pending?.then
            setPending(null)
            run?.()
          }
        }
      ]}
    >
      <Text tone="bad">{pending === null ? '' : `Moving ${name} ends the running fight of ${pending.fights.join(' and ')} with no reward.`}</Text>
    </Popup>
  )
  return { ask, popup }
}
