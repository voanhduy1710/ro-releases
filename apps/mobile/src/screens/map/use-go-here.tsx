import { useState, type ReactNode } from 'react'
import type { PartyId } from '@ro-idle/game-core'
import { dispatch, gameStore } from '../../store/use-game.ts'
import { Popup } from '../../ui/Popup.tsx'
import { Text } from '../../ui/Text.tsx'
import { showToast } from '../../ui/toast-store.ts'
import { partyLabel, sendLosesFight } from '../party/party-rows.ts'
import { useSendConfirm } from '../party/SendConfirm.tsx'
import { leavesTrainingGround, trainingWarning } from './go-here.ts'

interface Pending {
  text: string
  proceed: () => void
}

export { leavesTrainingGround, trainingWarning } from './go-here.ts'

/**
 * The training-ground gate before any order that moves a party to `map`: when it would leave the training ground for
 * good, `check` shows "Leave the training ground?" and runs `proceed` only on Leave; otherwise it runs `proceed` at
 * once. `popup` is to be rendered by the screen.
 */
export function useLeaveTrainingGate(): {
  check: (partyId: PartyId, map: string, proceed: () => void) => void
  popup: ReactNode
} {
  const [pending, setPending] = useState<Pending | null>(null)
  const check = (partyId: PartyId, map: string, proceed: () => void): void => {
    const { state, data } = gameStore.getState()
    const party = state.parties[partyId]
    if (party !== undefined && leavesTrainingGround(party, map)) setPending({ text: trainingWarning(state, data, party), proceed })
    else proceed()
  }
  const popup = (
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
  )
  return { check, popup }
}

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
  const [error, setError] = useState<string | null>(null)
  const gate = useLeaveTrainingGate()
  const confirm = useSendConfirm()
  const go = (partyId: PartyId, map: string, placeName: string, after?: () => void): void => {
    setError(null)
    const send = (): void => {
      // Read before the order: the engine accepts naming the map the party is on, and changes nothing.
      const before = gameStore.getState().state.parties[partyId]
      const noChange = before !== undefined && before.targetMap === map && before.activity.kind !== 'idle' && before.activity.kind !== 'held'
      const verb = !noChange ? 'is on its way to' : before.location === map && before.activity.kind !== 'travelling' ? 'is already in' : 'is already heading to'
      const refusal = dispatch({ kind: 'setPartyMap', partyId, map })
      if (refusal === null) {
        showToast(`${partyLabel(before)} ${verb} ${placeName}`, 'good')
        after?.()
      } else {
        setError(refusal.message)
      }
    }
    gate.check(partyId, map, () => {
      // Read again: a fight may have started while the warning was open.
      const now = gameStore.getState().state.parties[partyId]
      confirm.ask(`Sending ${now?.name ?? partyId} to ${placeName}`, sendLosesFight(now, map), send)
    })
  }
  const popup = (
    <>
      {gate.popup}
      {confirm.popup}
    </>
  )
  return { go, popup, error, clear: () => setError(null) }
}
