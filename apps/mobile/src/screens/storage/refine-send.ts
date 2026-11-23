import { applyCommand, type Command, type CommandError, type GameEvent } from '@ro-idle/game-core'
import { dispatch, gameStore } from '../../store/use-game.ts'

/**
 * Sends a command through the store and gives back the events the engine reported for it (the store's `dispatch`
 * keeps only the refusal). The engine is pure and its random source lives in the state, so working the command out
 * once on the state the store holds right now gives exactly the result the store's own `dispatch` applies next; the
 * events of that run are the ones shown. Used for `refine` (each try's `refined` / `refineFailed`) and `slotCard`.
 */
export function sendForEvents(command: Command): { error: CommandError | null; events: readonly GameEvent[] } {
  const { state, data } = gameStore.getState()
  const preview = applyCommand(state, data, command)
  const error = dispatch(command)
  return { error, events: error === null ? (preview.events ?? []) : [] }
}
