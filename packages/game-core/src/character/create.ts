import type { Character, CharacterId } from '../state/types.ts'

/** The stat points of a level 1 character: the first entry of `statpoints.json` (reference db/pre-re/statpoint.yml). */
export const START_STAT_POINTS = 48

export type NewCharacterInput = {
  id: CharacterId
  name: string
  gender: Character['gender']
  hair: Character['hair']
}

/**
 * A fresh character: a level 1 / job level 1 Novice with every stat at 1, the starting stat points and no skills.
 * HP and SP start at 1; the derived-stats rules own the real maximum, and the caller fills them when it knows it.
 */
export function createCharacter(input: NewCharacterInput): Character {
  return {
    id: input.id,
    name: input.name,
    gender: input.gender,
    hair: { ...input.hair },
    job: 'Novice',
    baseLevel: 1,
    jobLevel: 1,
    baseExp: 0,
    jobExp: 0,
    stats: { str: 1, agi: 1, vit: 1, int: 1, dex: 1, luk: 1 },
    statPoints: START_STAT_POINTS,
    skillPoints: 0,
    skills: {},
    equipment: {},
    carried: {},
    hp: 1,
    sp: 1,
    buildPlan: { stats: [], skills: [] },
    skillRules: [],
    restock: [],
    partyId: null
  }
}
