import type { GameEvent, GameState } from '@ro-idle/game-core'
import { alertSentence, notifyNames } from './schedule.ts'

export type AlertNote = { title: string; body: string }

/**
 * Stage 7: the notifications the exe shows at once for events that just happened (the page hidden, the game playing
 * on): a party held after its wipes, a restock that could not be bought. Same titles and sentences as the phone's
 * scheduled notifications (`schedule.ts`); every other event gives none.
 */
export function alertNotes(events: readonly GameEvent[], state: GameState, placeName: (map: string) => string): AlertNote[] {
  const names = notifyNames(state, placeName)
  const notes: AlertNote[] = []
  for (const event of events) {
    if (event.kind === 'partyHeld') {
      notes.push({ title: 'Party held', body: alertSentence('held', names.partyName(event.partyId), names.townName(event.partyId)) })
    } else if (event.kind === 'restockFailed') {
      notes.push({ title: 'Restock failed', body: alertSentence('restockFailed', names.partyName(event.partyId), names.townName(event.partyId)) })
    }
  }
  return notes
}
