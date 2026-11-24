import type { Character, Command } from '@ro-idle/game-core'
import type { AssetIndex, Gender } from '../../data/asset-lookup.ts'
import { FIRST_HAIR_STYLE, LAST_HAIR_STYLE } from '../create/create-form.ts'

/** The part of the art lookup the Look card needs. */
export type DyeLookup = Pick<AssetIndex, 'bodyColors' | 'hairColors'>

/** What the Look card offers a character: the hair styles, and the hair and clothes dyes its art has (0 first). */
export interface LookChoices {
  hairStyle: number
  firstStyle: number
  lastStyle: number
  hairColors: number[]
  hairColor: number
  clothesColors: number[]
  clothesColor: number
}

export function lookChoices(character: Character, lookup: DyeLookup): LookChoices {
  const gender: Gender = character.gender
  return {
    hairStyle: character.hair.style,
    firstStyle: FIRST_HAIR_STYLE,
    lastStyle: LAST_HAIR_STYLE,
    hairColors: lookup.hairColors(character.hair.style, gender),
    hairColor: character.hair.color,
    clothesColors: lookup.bodyColors(character.job, gender),
    clothesColor: character.clothesColor ?? 0
  }
}

/** The command for one change; a new hair style keeps the dye when that style has it, else goes back to 0. */
export function lookCommand(character: Character, lookup: DyeLookup, change: { hairStyle?: number; hairColor?: number; clothesColor?: number }): Command {
  const command: Command = { kind: 'setLook', characterId: character.id, ...change }
  if (change.hairStyle !== undefined && change.hairColor === undefined && !lookup.hairColors(change.hairStyle, character.gender).includes(character.hair.color)) {
    return { ...command, hairColor: 0 }
  }
  return command
}
