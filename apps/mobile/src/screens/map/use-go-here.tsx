import { useState, type ReactNode } from 'react'
import type { PartyId } from '@ro-idle/game-core'
import { dispatch, gameStore } from '../../store/use-game.ts'
import { Popup } from '../../ui/Popup.tsx'
import { Text } from '../../ui/Text.tsx'
import { sendLosesFight } from '../party/party-rows.ts'
import { useSendConfirm } from '../party/SendConfirm.tsx'
import { leavesTrainingGround, trainingWarning } from './go-here.ts'

interface Pending {
  text: string
  proceed: () => void
}

export { leavesTrainingGround, trainingWarning } from './go-here.ts'

/**
 * The one way to send a party to a map: first the training-ground warning (when it leaves for good), then the usual
 * lost-fight confirmation, then `setPartyMap`. A refusal lands in `error`; `after` runs when the order was accepted.
 * `popup` (both dialogs) is to be rendered by the screen.
 */
export function useGoHere(): {
  go: (partyId: PartyId, map: string, placeName: string, after?: () => void) => void
  popup: ReactNode
  error: string | null
  clear: () => void
} {
  const [pending, setPending] = useState<Pending | null>(null)
  const [error, setError] = useState<string | null>(null)
  const confirm = useSendConfirm()
  const go = (partyId: PartyId, map: string, placeName: string, after?: () => void): void => {
    setError(null)
    const { state, data } = gameStore.getState()
    const party = state.parties[partyId]
    const send = (): void => {
      const refusal = dispatch({ kind: 'setPartyMap', partyId, map })
      if (refusal === null) after?.()
      else setError(refusal.message)
    }
    const proceed = (): void => {
      // Read again: a fight may have started while the warning was open.
      const now = gameStore.getState().state.parties[partyId]
      confirm.ask(`Sending ${now?.name ?? partyId} to ${placeName}`, sendLosesFight(now, map), send)
    }
    if (party !== undefined && leavesTrainingGround(party, map)) setPending({ text: trainingWarning(state, data, party), proceed })
    else proceed()
  }
  const popup = (
    <>
      <Popup
        visible={pending !== null}
        title="Leave the training ground?"
        onRequestClose={() => setPending(null)}
        buttons={[
          { label: 'Cancel', onPress: () => setPending(null) },
          {
            label: 'Leave',
            onPress: () => {
              const run = pending?.proceed
              setPending(null)
              run?.()
            }
          }
        ]}
      >
        <Text>{pending === null ? '' : pending.text}</Text>
      </Popup>
      {confirm.popup}
    </>
  )
  return { go, popup, error, clear: () => setError(null) }
}
