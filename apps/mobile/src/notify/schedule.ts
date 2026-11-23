import { tuning, type CatchUpAlertKind, type GameState, type PartyId, type PredictedAlert } from '@ro-idle/game-core'

/**
 * Stage 4 Task 11, the pure half: turns the alerts `predictAlerts` found into the local notifications to schedule
 * when the app goes to the background. No device code here: the native scheduler (and its web no-op) takes this
 * list as it is, cancels everything when the app comes back, and the prediction is refreshed every
 * `tuning.notifyRefreshMs` while the app is open.
 */

export type PlannedNotification = {
  /** Stable for the same alert (party, kind, game time), so planning twice schedules nothing twice. */
  id: string
  /** Wall-clock time to show it at: `nowWallMs + (atMs − clockMs)`. */
  atWallMs: number
  title: string
  body: string
}

/** What the texts need: a party's name, and the readable name of the town it waits in. */
export type NotifyNames = {
  partyName(partyId: PartyId): string
  townName(partyId: PartyId): string
}

/** The names from a game state; `placeName` turns a map code into a readable name (the app: its map name lookup). */
export function notifyNames(state: GameState, placeName: (map: string) => string): NotifyNames {
  return {
    partyName: (partyId) => state.parties[partyId]?.name ?? partyId,
    townName: (partyId) => {
      const town = state.parties[partyId]?.town
      return town === undefined ? 'town' : placeName(town)
    }
  }
}

/** The sentence for an alert: "Party 2 is held in Payon after 3 wipes." / "Party 1 is waiting in its town: a restock item could not be bought." */
export function alertSentence(kind: CatchUpAlertKind, partyName: string, townName: string): string {
  return kind === 'held'
    ? `${partyName} is held in ${townName} after ${tuning.wipesBeforeHold} wipes.`
    : `${partyName} is waiting in its town: a restock item could not be bought.`
}

const TITLES: Record<CatchUpAlertKind, string> = { held: 'Party held', restockFailed: 'Restock failed' }

/**
 * One notification per alert still ahead (`atMs > clockMs`), in time order, ids unique. `clockMs` is the game's
 * clock when the alerts were predicted and `nowWallMs` the wall clock at that same moment.
 */
export function planNotifications(alerts: readonly PredictedAlert[], clockMs: number, nowWallMs: number, names: NotifyNames): PlannedNotification[] {
  const planned: PlannedNotification[] = []
  const seen = new Set<string>()
  for (const alert of alerts) {
    const aheadMs = alert.atMs - clockMs
    if (!(aheadMs > 0)) continue
    const id = `alert:${alert.partyId}:${alert.kind}:${alert.atMs}`
    if (seen.has(id)) continue
    seen.add(id)
    planned.push({
      id,
      atWallMs: nowWallMs + aheadMs,
      title: TITLES[alert.kind],
      body: alertSentence(alert.kind, names.partyName(alert.partyId), names.townName(alert.partyId))
    })
  }
  return planned.sort((a, b) => a.atWallMs - b.atWallMs || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
}
