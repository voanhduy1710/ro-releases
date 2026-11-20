import type { GameData } from '../data/game-data.ts'
import { clampHpSp } from '../derive/hp-sp.ts'
import { canWear } from '../equipment/wear.ts'
import { openEncounter } from '../fight/encounter.ts'
import { firstActionAt } from '../fight/schedule.ts'
import { overwrite } from '../fight/status-changes.ts'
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

/** The character without its ammunition when that no longer fits what it holds, its job or its level. */
function withFittingAmmo(character: Character, state: GameState, data: GameData): Character {
  if (character.ammo === null) return character
  const item = data.item(character.ammo)
  if (item !== undefined && canWear(character, item, 'ammo', state, data) === null) return character
  return { ...character, ammo: null }
}

/**
 * Stores a character whose level, stats, skills, gear or load just changed: ammunition that no longer fits is
 * put away, HP and SP are brought back inside the new maximum, and if the character is in a fight its fighter
 * there is worked out again from the new numbers, keeping the HP, SP and statuses it has. A cast in progress is
 * dropped. A fighter that lost or regained the means to attack leaves or rejoins the schedule.
 */
export function putChangedCharacter(draft: Draft, data: GameData, changed: Character): void {
  const fitted = withFittingAmmo(changed, draft.state, data)
  const character = clampHpSp(fitted, playerFighter(fitted, draft.state, data))
  putCharacter(draft, character)

  const party = character.partyId === null ? undefined : draft.state.parties[character.partyId]
  if (party === undefined || party.encounter === null) return
  const enc = openEncounter(party.encounter)
  const index = enc.players.findIndex((fighter) => fighter.id === character.id)
  const old = enc.players[index]
  if (old === undefined) return

  // The fight holds the true statuses; they go with the character so that its numbers are worked out from them.
  const current = character.statuses === old.statuses ? character : { ...character, statuses: old.statuses }
  if (current !== character) putCharacter(draft, current)
  const fighter = old
  overwrite(fighter, playerFighter(current, draft.state, data))
  if (fighter.casting !== undefined) {
    delete fighter.casting
    enc.next[fighter.id] = draft.state.clockMs
  }
  if (fighter.hp > 0) {
    if (!canAttack(fighter, data)) delete enc.next[fighter.id]
    else enc.next[fighter.id] ??= firstActionAt(fighter, draft.state.clockMs)
  }
  countAttackers(enc, data)
  putParty(draft, { ...party, encounter: enc })
}
