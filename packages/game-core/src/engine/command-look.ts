import { isHairStyleRemoved } from '@ro-idle/game-data'
import { openDraft, putCharacter } from './draft.ts'
import { characterOf, invalid, isWhole, unknownCharacter } from './command-kit.ts'
import type { Command, CommandResult } from './command-types.ts'
import type { GameState } from '../state/types.ts'

type SetLook = Extract<Command, { kind: 'setLook' }>

/**
 * Changes a character's hair style, hair colour and clothes colour; free (stage 6 plan, Task 8: the builder's call;
 * RO charges dyestuffs, which is crafting). Only looks change, so nothing is derived again and a fight goes on. Each
 * value is a whole number from 0 to 999, like the hair a character is made with; a value without art is drawn with
 * the sheet's own colours.
 */
export function setLook(state: GameState, command: SetLook): CommandResult {
  const character = characterOf(state, command.characterId)
  if (character === undefined) return unknownCharacter(state, command.characterId)
  for (const field of ['hairStyle', 'hairColor', 'clothesColor'] as const) {
    const value = command[field]
    if (value !== undefined && !isWhole(value, 0, 999)) return invalid(state, field, 'A look is a whole number from 0 to 999.')
  }
  if (command.hairStyle !== undefined && isHairStyleRemoved(command.hairStyle, character.gender)) {
    return invalid(state, 'hairStyle', 'That hair style has no art and is not in the game.')
  }
  const draft = openDraft(state)
  putCharacter(draft, {
    ...character,
    hair: { style: command.hairStyle ?? character.hair.style, color: command.hairColor ?? character.hair.color },
    ...(command.clothesColor === undefined ? {} : { clothesColor: command.clothesColor })
  })
  return { state: draft.state, error: null }
}
