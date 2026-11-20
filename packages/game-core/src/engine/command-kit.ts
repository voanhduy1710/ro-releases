import type { GameData } from '../data/game-data.ts'
import { clampHpSp } from '../derive/hp-sp.ts'
import { openEncounter } from '../fight/encounter.ts'
import { firstActionAt } from '../fight/schedule.ts'
import { canAttack, countAttackers } from '../fight/targeting.ts'
import type { Character, GameState, RuleError } from '../state/types.ts'
import type { CommandError, CommandResult } from './command-types.ts'
import { putCharacter, putParty } from './draft.ts'
import type { Draft } from './draft.ts'
import { playerFighter } from './fighter.ts'

/** Shared pieces of the command handlers. */

export function refuse(state: GameState, error: CommandError): CommandResult {
  return { state, error }
}

export function ruleRefusal(state: GameState, rule: RuleError): CommandResult {
  return { state, error: { kind: 'rule', rule: rule.kind, message: rule.message } }
}

export function invalid(state: GameState, field: string, message: string): CommandResult {
  return { state, error: { kind: 'invalidInput', field, message } }
}

export function unknownCharacter(state: GameState, characterId: unknown): CommandResult {
  const shown = String(characterId)
  return { state, error: { kind: 'unknownCharacter', characterId: shown, message: `There is no character ${shown}.` } }
}

/** True for a whole number from `min` to `max`. Commands may come from outside TypeScript, so nothing is assumed. */
export function isWhole(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max
}

/** The character a command names, or undefined. Only the state's own entries count, not `toString` and the like. */
export function characterOf(state: GameState, characterId: unknown): Character | undefined {
  if (typeof characterId !== 'string' || !Object.hasOwn(state.characters, characterId)) return undefined
  return state.characters[characterId]
}

/**
 * Stores a character whose level, stats, skills or gear just changed: HP and SP are brought back inside the new
 * maximum, and if the character is in a fight its fighter there is rebuilt from the new numbers, keeping the HP
 * and SP it has left. A fighter that lost or regained the means to attack leaves or rejoins the schedule.
 */
export function putChangedCharacter(draft: Draft, data: GameData, changed: Character): void {
  const character = clampHpSp(changed, playerFighter(changed, draft.state, data))
  putCharacter(draft, character)

  const party = character.partyId === null ? undefined : draft.state.parties[character.partyId]
  if (party === undefined || party.encounter === null) return
  const enc = openEncounter(party.encounter)
  const index = enc.players.findIndex((fighter) => fighter.id === character.id)
  const old = enc.players[index]
  if (old === undefined) return

  const fresh = playerFighter(character, draft.state, data)
  const fighter = {
    ...fresh,
    hp: Math.min(old.hp, fresh.maxHp),
    sp: Math.min(old.sp, fresh.maxSp),
    statuses: old.statuses
  }
  enc.players[index] = fighter
  if (fighter.hp > 0) {
    if (!canAttack(fighter, data)) delete enc.next[fighter.id]
    else enc.next[fighter.id] ??= firstActionAt(fighter, draft.state.clockMs)
  }
  countAttackers(enc, data)
  putParty(draft, { ...party, encounter: enc })
}
