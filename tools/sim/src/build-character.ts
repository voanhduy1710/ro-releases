import { applyCommand, createNewGame } from '@ro-idle/game-core'
import type { Command, GameData, GameState, RestockRule } from '@ro-idle/game-core'
import { STATS } from '@ro-idle/game-data'
import { SimError } from './options.ts'
import type { SimOptions } from './options.ts'
import { parseRules } from './rules.ts'

export const CHARACTER_ID = 'c1'
export const PARTY_ID = 'p1'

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
 * Gives and wears one item. Weapons and armour go through `debugGiveItem` and `equip`. Ammunition is not a piece:
 * its type is unlocked for the account (the plain Arrow already is) and chosen with `equipAmmo`; it is unlimited
 * and weighs nothing.
 */
function wear(state: GameState, data: GameData, name: string, refine: number): GameState {
  const item = data.itemByName(name)
  if (item === undefined) throw new SimError(`There is no item "${name}" (use the internal name, for example Blade_).`)
  if (item.type === 'Ammo') {
    state = apply(state, data, { kind: 'debugUnlockArrow', itemId: item.id })
    return apply(state, data, { kind: 'equipAmmo', characterId: CHARACTER_ID, itemId: item.id })
  }
  state = apply(state, data, { kind: 'debugGiveItem', itemId: item.id, refine })
  return apply(state, data, { kind: 'equip', characterId: CHARACTER_ID, pieceId: newestPiece(state, item.id) })
}

/**
 * A new game with one character of the requested build, made only through commands, standing in Prontera and
 * already told to go to the map: it is served in town (restocked from its list), then walks there. Throws
 * `SimError` (with the engine's message) for an unknown job, item or map, a map with no route from Prontera,
 * stats the level cannot pay for, or gear the job cannot wear.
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

  for (const [name, level] of Object.entries(options.skills)) {
    const skill = data.skillByName(name)
    if (skill === undefined) throw new SimError(`There is no skill "${name}" (use the internal name, for example SM_BASH).`)
    state = apply(state, data, { kind: 'debugSetSkill', characterId: CHARACTER_ID, skillId: skill.id, level })
  }
  for (const [name, amount] of Object.entries(options.carry)) {
    const item = data.itemByName(name)
    if (item === undefined) throw new SimError(`There is no item "${name}" (use the internal name, for example Red_Potion).`)
    state = apply(state, data, { kind: 'debugGiveItem', itemId: item.id, amount })
    state = apply(state, data, { kind: 'carryItem', characterId: CHARACTER_ID, itemId: item.id, amount })
  }
  if (options.rules !== '') {
    state = apply(state, data, { kind: 'setSkillRules', characterId: CHARACTER_ID, rules: parseRules(options.rules, data, options.skills) })
  }
  const restock: RestockRule[] = Object.entries(options.restock).map(([name, amount]) => {
    const item = data.itemByName(name)
    if (item === undefined) throw new SimError(`There is no item "${name}" (use the internal name, for example Red_Potion).`)
    return { itemId: item.id, amount }
  })
  if (restock.length > 0) state = apply(state, data, { kind: 'setRestock', characterId: CHARACTER_ID, rules: restock })
  if (options.zeny > 0) state = apply(state, data, { kind: 'debugGiveZeny', amount: options.zeny })
  // Skills and gear may have raised the maximum: start at full HP and SP.
  state = apply(state, data, { kind: 'debugSetLevel', characterId: CHARACTER_ID, baseLevel: options.baseLevel, jobLevel })
  return apply(state, data, { kind: 'setPartyMap', partyId: PARTY_ID, map: options.map })
}
