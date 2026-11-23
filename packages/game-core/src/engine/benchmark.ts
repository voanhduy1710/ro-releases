import type { Stat } from '@ro-idle/game-data'
import type { GameData } from '../data/game-data.ts'
import type { GameState } from '../state/types.ts'
import type { Command } from './command-types.ts'
import { applyCommand } from './commands.ts'
import { createNewGame } from './new-game.ts'
import { advance } from './advance.ts'

/** Game time the benchmark plays: 8 hours. */
const BENCHMARK_MS = 8 * 3_600_000
const BENCHMARK_MAP = 'prt_fild08'
const BENCHMARK_STATS: [Stat, number][] = [['str', 50], ['agi', 30], ['vit', 20], ['dex', 20]]

/** Applies commands in turn and throws at the first one that is refused (the benchmark's own setup must be valid). */
function play(state: GameState, data: GameData, commands: Command[]): GameState {
  for (const command of commands) {
    const result = applyCommand(state, data, command)
    if (result.error !== null) throw new Error(`benchmark setup: ${command.kind} was refused: ${result.error.message}`)
    state = result.state
  }
  return state
}

/**
 * Speed benchmark: one level 60 Knight with a Claymore farms `prt_fild08` for 8 game hours. Returns how many
 * fights were played and how many milliseconds the calculation took by the caller's clock (`nowMs`), so this
 * file needs no clock of its own. Setup, and the walk from Prontera to the map, are not timed.
 */
export function runBenchmark(data: GameData, nowMs: () => number): { fights: number; ms: number } {
  const claymore = data.itemByName('Claymore')
  if (claymore === undefined) throw new Error('benchmark setup: the data has no Claymore')
  let state = createNewGame(1)
  state = { ...state, settings: { ...state.settings, debug: true } }
  const raises: Command[] = BENCHMARK_STATS.flatMap(([stat, value]) =>
    Array.from({ length: value - 1 }, (): Command => ({ kind: 'raiseStat', characterId: 'c1', stat }))
  )
  state = play(state, data, [
    { kind: 'createCharacter', name: 'Bench', gender: 'Male', hair: { style: 1, color: 1 } },
    { kind: 'debugSetLevel', characterId: 'c1', baseLevel: 60, jobLevel: 30, job: 'Knight' },
    ...raises,
    { kind: 'debugGiveItem', itemId: claymore.id }
  ])
  const pieceId = Object.values(state.account.storage.pieces).find((piece) => piece.itemId === claymore.id)?.id
  if (pieceId === undefined) throw new Error('benchmark setup: the Claymore was not stored')
  state = play(state, data, [
    { kind: 'equip', characterId: 'c1', pieceId },
    { kind: 'setPartyMap', partyId: 'p1', map: BENCHMARK_MAP }
  ])
  // The party is served in town and walks to the map first; the trip is not part of what is measured.
  while (state.parties.p1?.activity.kind !== 'fighting') state = advance(state, data, 1_000, undefined, { collectEvents: false }).state

  const started = nowMs()
  const { events } = advance(state, data, BENCHMARK_MS)
  const ms = nowMs() - started
  return { fights: events.filter((event) => event.kind === 'encounterEnd').length, ms }
}
