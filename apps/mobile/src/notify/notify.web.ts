import type { GameEvent, GameState } from '@ro-idle/game-core'
import { readableMapName } from '../data/map-name-table.ts'
import { host } from '../platform/host.ts'
import { alertNotes } from './alert-events.ts'

/**
 * The exe: `partyHeld` and `restockFailed` events become Windows notifications through the shell's bridge (the
 * shell shows them only while the window is minimised or not focused). A plain browser shows nothing.
 */
export function notifyAlertEvents(events: readonly GameEvent[], state: GameState): void {
  const bridge = host.bridge
  if (bridge === null || events.length === 0) return
  for (const note of alertNotes(events, state, (map) => readableMapName(map) ?? map)) bridge.notify(note.title, note.body)
}
