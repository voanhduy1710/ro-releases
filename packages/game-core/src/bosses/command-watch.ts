import type { GameData } from '../data/game-data.ts'
import { invalid, refuse } from '../engine/command-kit.ts'
import type { Command, CommandResult } from '../engine/command-types.ts'
import type { GameState } from '../state/types.ts'
import { bossTimer } from './timers.ts'

/**
 * `watchBoss` (stage 6 Task 3): marks a boss timer as watched or not. A boss that was never killed and is not
 * watched keeps no entry in `GameState.bosses` (timers are stored lazily, bosses/timers.ts). Refused with
 * `unknownBoss` for a key that is no fixed MVP spawn, `invalidInput` when `watched` is not true or false.
 */
export function watchBoss(state: GameState, data: GameData, command: Extract<Command, { kind: 'watchBoss' }>): CommandResult {
  const key: unknown = command.key
  const timer = typeof key === 'string' ? bossTimer(state, data, key) : undefined
  if (timer === undefined) {
    return refuse(state, { kind: 'unknownBoss', key: String(key), message: `There is no MVP boss spawn ${String(key)}.` })
  }
  if (typeof command.watched !== 'boolean') return invalid(state, 'watched', 'Watched is on or off.')
  if (timer.watched === command.watched) return { state, error: null }
  const name = key as string
  const bosses = { ...state.bosses }
  const changed = { ...timer, watched: command.watched }
  const untouched = changed.respawnAtMs === null && changed.lastKilledAtMs === null && changed.lastMvp === null && !changed.watched
  if (untouched) delete bosses[name]
  else bosses[name] = changed
  return { state: { ...state, bosses }, error: null }
}
