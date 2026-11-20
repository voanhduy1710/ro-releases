import { applyCommand, createNewGame } from '@ro-idle/game-core'
import type { Command, GameData, GameState } from '@ro-idle/game-core'
import { STATS } from '@ro-idle/game-data'
import { SimError } from './options.ts'
import type { SimOptions } from './options.ts'

export const CHARACTER_ID = 'c1'

/** Applies one command; a refusal becomes a `SimError` carrying the engine's own message. */
function apply(state: GameState, data: GameData, command: Command): GameState {
  const result = applyCommand(state, data, command)
  if (result.error !== null) throw new SimError(result.error.message)
  return result.state
}

/** The id of the newest piece of this item in the storage. */
function newestPiece(state: GameState, itemId: number): string {
  const ids = Object.values(state.account.storage.pieces).filter((piece) => piece.itemId === itemId)
  const id = ids.at(-1)?.id
  if (id === undefined) throw new SimError('Internal error: the item was given but is not in the storage.')
  return id
}

/**
 * Gives and wears one item. Weapons and armour go through `debugGiveItem`. Ammunition cannot: the engine keeps it
 * as a counted stack, but `equip` only takes pieces, so no arrow could ever be worn (reported to the game-core
 * author). Until that is decided, the simulator puts one unrefined ammunition piece into the storage itself and
 * wears it with the real `equip` command; stage 2 never uses ammunition up.
 */
function wear(state: GameState, data: GameData, name: string, refine: number): GameState {
  const item = data.itemByName(name)
  if (item === undefined) throw new SimError(`There is no item "${name}" (use the internal name, for example Blade_).`)
  if (item.type === 'Ammo') {
    const id = `i${state.nextIds.piece}`
    state = {
      ...state,
      nextIds: { ...state.nextIds, piece: state.nextIds.piece + 1 },
      account: {
        ...state.account,
        storage: { ...state.account.storage, pieces: { ...state.account.storage.pieces, [id]: { id, itemId: item.id, refine: 0, cards: [] } } }
      }
    }
    return apply(state, data, { kind: 'equip', characterId: CHARACTER_ID, pieceId: id })
  }
  state = apply(state, data, { kind: 'debugGiveItem', itemId: item.id, refine })
  return apply(state, data, { kind: 'equip', characterId: CHARACTER_ID, pieceId: newestPiece(state, item.id) })
}

/**
 * A new game with one character of the requested build, made only through commands, already sent to the map.
 * Throws `SimError` (with the engine's message) for an unknown job, item or map, stats the level cannot pay for,
 * or gear the job cannot wear.
 */
export function buildCharacter(data: GameData, options: SimOptions): GameState {
  const job = data.job(options.job)
  if (job === undefined) throw new SimError(`There is no job "${options.job}".`)
  const jobLevel =
    options.jobLevel ?? Math.min(job.maxJobLevel, Math.max(1, Math.round((options.baseLevel * job.maxJobLevel) / job.maxBaseLevel)))

  let state = createNewGame(options.seed)
  state = { ...state, settings: { ...state.settings, debug: true, expRate: options.expRate, dropRate: options.dropRate } }
  state = apply(state, data, { kind: 'createCharacter', name: 'Sim', gender: 'Male', hair: { style: 1, color: 1 } })
  state = apply(state, data, { kind: 'debugSetLevel', characterId: CHARACTER_ID, baseLevel: options.baseLevel, jobLevel, job: job.name })

  for (const stat of STATS) {
    for (let at = 1; at < (options.stats[stat] ?? 1); at++) {
      state = apply(state, data, { kind: 'raiseStat', characterId: CHARACTER_ID, stat })
    }
  }
  if (options.weapon !== undefined) state = wear(state, data, options.weapon, options.refine)
  for (const name of options.armor) state = wear(state, data, name, 0)
  return apply(state, data, { kind: 'setTargetMap', characterId: CHARACTER_ID, map: options.map })
}
