import { applyCommand, type Command, type GameData, type GameState } from '@ro-idle/game-core'
import type { StoreApi } from 'zustand/vanilla'
import type { GameStore } from './game-store.ts'

/** Test setup for existing rosters: qualify creation temporarily, then restore the original character exactly.
 * Tests of the progression gate itself use the real command directly. Never used by an application screen.
 */
export function rosterFixture(state: GameState, data: GameData, command: Command): GameState {
  const first = Object.values(state.characters)[0]
  const qualifies = command.kind === 'createCharacter' && first !== undefined && !Object.values(state.characters).some((c) => c.baseLevel >= 30)
  const input = qualifies ? { ...state, characters: { ...state.characters, [first.id]: { ...first, baseLevel: 30 } } } : state
  const result = applyCommand(input, data, command)
  if (result.error !== null) throw new Error(result.error.message)
  return qualifies ? { ...result.state, characters: { ...result.state.characters, [first.id]: first } } : result.state
}

export function dispatchRosterFixture(store: StoreApi<GameStore>, command: Command): void {
  const { state, data } = store.getState()
  store.setState({ state: rosterFixture(state, data, command) })
}
