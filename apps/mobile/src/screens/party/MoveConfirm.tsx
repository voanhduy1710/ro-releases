import type { PartyId } from '@ro-idle/game-core'
import { useState, type ReactNode } from 'react'
import { gameStore } from '../../store/use-game.ts'
import { Popup } from '../../ui/Popup.tsx'
import { Text } from '../../ui/Text.tsx'
import { fightsLostBy, lossText, type FightRisk } from './party-rows.ts'

interface Pending {
  characterId: string
  risk: FightRisk
  then: () => void
}

/**
 * Moving a character (`assignToParty`) out of a party in a fight loses that fight (the members still standing die and
 * pay the death penalty); the party it joins loses nothing. `ask` runs `then` at once when no fight is at risk, and
 * otherwise first asks, naming the fight. `popup` is to be rendered by the screen.
 */
export function useMoveConfirm(): { ask: (characterId: string, partyId: PartyId | null, then: () => void) => void; popup: ReactNode } {
  const [pending, setPending] = useState<Pending | null>(null)
  const ask = (characterId: string, partyId: PartyId | null, then: () => void): void => {
    const risk = fightsLostBy(gameStore.getState().state, characterId, partyId)
    if (risk.sure.length === 0 && risk.maybe.length === 0) then()
    else setPending({ characterId, risk, then })
  }
  const name = pending === null ? '' : (gameStore.getState().state.characters[pending.characterId]?.name ?? pending.characterId)
  const popup = (
    <Popup
      visible={pending !== null}
      title="Lose the fight?"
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
      <Text tone="bad">{pending === null ? '' : lossText(`Moving ${name}`, pending.risk)}</Text>
    </Popup>
  )
  return { ask, popup }
}
