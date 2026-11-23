import type { GameData } from '../data/game-data.ts'
import type { GameState, PartyId } from '../state/types.ts'
import { tuning } from '../tuning.ts'
import { catchUp, type CatchUpAlertKind } from './catch-up.ts'

/** A moment the player will be needed: party `partyId` held after its wipes, or unable to restock, at game time `atMs`. */
export type PredictedAlert = { partyId: PartyId; kind: CatchUpAlertKind; atMs: number }

/**
 * Stage 4 Task 11: the alerts the next `horizonMs` of game time will bring if the player does nothing, read off the
 * summary of a `catchUp` of that length (the same rules, rates and random draws as the real time away will use, so
 * an alert is predicted at the very moment it will happen as long as nothing is changed meanwhile). `state` is not
 * changed. Sorted by time, then party id; a party already held is not announced again.
 */
export function predictAlerts(state: GameState, data: GameData, horizonMs: number = tuning.notifyHorizonMs): PredictedAlert[] {
  const { summary } = catchUp(state, data, horizonMs)
  const alerts: PredictedAlert[] = []
  for (const [partyId, party] of Object.entries(summary.parties)) {
    for (const alert of party.alerts) alerts.push({ partyId, kind: alert.kind, atMs: alert.atMs })
  }
  return alerts.sort((a, b) => a.atMs - b.atMs || (a.partyId < b.partyId ? -1 : a.partyId > b.partyId ? 1 : 0))
}
