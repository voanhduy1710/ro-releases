import type { GameEvent, GameState } from '@ro-idle/game-core'

/**
 * Shows a notification at once for alert events (`partyHeld`, `restockFailed`). Only the exe does (`notify.web.ts`);
 * the phone schedules its notifications ahead instead (`schedule.ts`), so here it does nothing. Import without the
 * file extension so that the bundler picks the web twin.
 */
export function notifyAlertEvents(_events: readonly GameEvent[], _state: GameState): void {}
