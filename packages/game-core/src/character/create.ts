import { SKILL } from '../skills/ids.ts'
import { tuning } from '../tuning.ts'
import type { Character, CharacterId, SkillRule } from '../state/types.ts'

/** The stat points of a level 1 character: the first entry of `statpoints.json` (reference db/pre-re/statpoint.yml). */
export const START_STAT_POINTS = 48

export type NewCharacterInput = {
  id: CharacterId
  name: string
  gender: Character['gender']
  hair: Character['hair']
}

/**
 * A fresh character: a level 1 / job level 1 Novice with every stat at 1 and the starting stat points. HP and SP
 * start at 1; the derived-stats rules own the real maximum, and the caller fills them when it knows it.
 *
 * It knows First Aid: that is a quest skill, which skill points cannot buy (`learnSkill` refuses it), and the
 * game has no quests, so every character is simply given it (builder's call, for the owner's review).
 */
export function createCharacter(input: NewCharacterInput): Character {
  const skills: Character['skills'] = { [SKILL.NV_FIRSTAID]: 1 }
  // Owner 2026-12-11: potion below 30% HP, First Aid below 60% HP (when known), sit below 50% HP, sit below 20% SP.
  const rules: SkillRule[] = [
    { id: 'r1', when: { kind: 'selfHpBelow', percent: tuning.startingPotion.hpPercent }, then: { kind: 'item', itemId: tuning.startingPotion.itemId } }
  ]
  // Always true today; stays so a future start without the skill gets no rule it cannot use.
  if (skills[SKILL.NV_FIRSTAID] !== undefined) {
    rules.push({ id: 'r2', when: { kind: 'selfHpBelow', percent: tuning.startingFirstAidHpPercent }, then: { kind: 'skill', skillId: SKILL.NV_FIRSTAID, level: 1 } })
  }
  rules.push(
    { id: 'r3', when: { kind: 'selfHpBelow', percent: tuning.startingRestHpPercent }, then: { kind: 'sit' } },
    { id: 'r4', when: { kind: 'selfSpBelow', percent: tuning.startingRestSpPercent }, then: { kind: 'sit' } }
  )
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
    skills,
    equipment: {},
    carried: {},
    ammo: null,
    hp: 1,
    sp: 1,
    statuses: {},
    buildPlan: { stats: [], skills: [] },
    skillRules: rules,
    restock: [],
    partyId: null
  }
}
