import type { GameData } from '../data/game-data.ts'
import type { GameState, PartyId } from '../state/types.ts'
import { tuning } from '../tuning.ts'
import { catchUp, type CatchUpAlertKind } from './catch-up.ts'

/**
 * A moment the player will be needed: party `partyId` held after its wipes, or unable to restock, at game time
 * `atMs`; or (stage 6 Task 3) a watched boss, `key` = `${map}:${mobId}`, back at `atMs` (`bossUp`, no party).
 */
export type PredictedAlert =
  | { partyId: PartyId; kind: CatchUpAlertKind; atMs: number }
  | { partyId: null; kind: 'bossUp'; key: string; atMs: number }

/** What an alert is about, for sorting: the party id, or the boss key after every party. */
const subjectOf = (alert: PredictedAlert): string => (alert.kind === 'bossUp' ? `~${alert.key}` : alert.partyId)

/**
 * Stage 4 Task 11: the alerts the next `horizonMs` of game time will bring if the player does nothing, read off the
 * summary of a `catchUp` of that length (the same rules, rates and random draws as the real time away will use, so
 * an alert is predicted at the very moment it will happen as long as nothing is changed meanwhile). `state` is not
 * changed. Sorted by time, then party id (boss alerts after the parties' at the same moment, by key); a party already
 * held is not announced again.
 *
 * Stage 6 Task 3: a boss timer marked `watched` adds a `bossUp` alert at each moment the boss comes back within the
 * horizon - the respawn rolled at a kill before now, and those of kills the catch-up itself makes (an `auto` hunt).
 */
export function predictAlerts(state: GameState, data: GameData, horizonMs: number = tuning.notifyHorizonMs): PredictedAlert[] {
  const { summary } = catchUp(state, data, horizonMs)
  const alerts: PredictedAlert[] = []
  for (const [partyId, party] of Object.entries(summary.parties)) {
    for (const alert of party.alerts) alerts.push({ partyId, kind: alert.kind, atMs: alert.atMs })
  }
  for (const up of summary.bossesUp ?? []) {
    if (state.bosses[up.key]?.watched === true) alerts.push({ partyId: null, kind: 'bossUp', key: up.key, atMs: up.atMs })
  }
  return alerts.sort((a, b) => {
    const x = subjectOf(a)
    const y = subjectOf(b)
    return a.atMs - b.atMs || (x < y ? -1 : x > y ? 1 : 0)
  })
}
