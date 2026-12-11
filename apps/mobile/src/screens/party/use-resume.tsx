import type { ReactNode } from 'react'
import { mapPlaceName } from '../../data/map-names.ts'
import { dispatch, gameStore } from '../../store/use-game.ts'
import { showToast } from '../../ui/toast-store.ts'
import { resumeText } from '../fight/home-view.ts'
import { partiesFightRisk, partyLabel } from './party-rows.ts'
import { useSendConfirm } from './SendConfirm.tsx'

/**
 * Resume a held party and say so in a toast (the error, if the order is refused). Always asks `useSendConfirm`
 * first, so a fight at risk is named before it is lost. `popup` is to be rendered by the screen; `after` runs once
 * the party was resumed (or refused).
 */
export function useResumeAndToast(): { resume: (partyId: string, after?: () => void) => void; popup: ReactNode } {
  const confirm = useSendConfirm()
  const resume = (partyId: string, after?: () => void): void => {
    const state = gameStore.getState().state
    confirm.ask(`Resuming ${partyLabel(state.parties[partyId])}`, partiesFightRisk(state, [partyId]), () => {
      const error = dispatch({ kind: 'resumeParty', partyId })
      const party = gameStore.getState().state.parties[partyId]
      if (error !== null) showToast(error.message, 'bad')
      else if (party !== undefined) showToast(resumeText(party, mapPlaceName), 'good')
      after?.()
    })
  }
  return { resume, popup: confirm.popup }
}
