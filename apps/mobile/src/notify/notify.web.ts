import type { GameEvent, GameState } from '@ro-idle/game-core'
import { mapDisplayName } from '../data/map-names.ts'
import { host } from '../platform/host.ts'
import { alertNotes } from './alert-events.ts'

/**
 * The exe: `partyHeld` and `restockFailed` events become Windows notifications through the shell's bridge (the
 * shell shows them only while the window is minimised or not focused). A plain browser shows nothing. Places read
 * as name + code (`mapDisplayName`), as everywhere else in the game.
 */
export function notifyAlertEvents(events: readonly GameEvent[], state: GameState): void {
  const bridge = host.bridge
  if (bridge === null || events.length === 0) return
  for (const note of alertNotes(events, state, mapDisplayName)) bridge.notify(note.title, note.body)
}
