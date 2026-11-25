import { describe, expect, it } from 'vitest'
import { companionFighters } from '../companions/combatant.ts'
import { MERCENARY_CONTRACT_MS, mercenaryRow } from '../companions/mercenary.ts'
import { mercenaryCaster } from '../companions/mercenary-turn.ts'
import { mercenarySkills } from '../companions/combatant.ts'
import { gameWith, withCharacter } from '../companions/test-kit.ts'
import { loadTestData } from '../data/test-data.ts'
import { openDraft } from '../engine/draft.ts'
import { playerFighter } from '../engine/fighter.ts'
import { startEncounter } from '../fight/encounter.ts'
import { monsterOf } from '../fight/test-kit.ts'
import type { Combatant } from '../state/types.ts'
import './all.ts'
import { MERCENARY_SKILL as M } from './mercenary-ids.ts'
import { skillCost, skillProblem } from './pipeline.ts'

const data = loadTestData()

describe('a companion needs SP strictly above the cost (skill.cpp:3605-3609, re-run at :5063)', () => {
  const row = mercenaryRow(data, 'Swordman', 1)!
  const state = withCharacter(gameWith(data), 'c1', {
    baseLevel: 50,
    mercenary: { mercId: row.id, hp: row.hp, sp: row.sp, contractEndsAtMs: MERCENARY_CONTRACT_MS, kills: 0 }
  })
  const draft = openDraft(state)
  const character = draft.state.characters.c1!
  const ownerFighter = playerFighter(character, draft.state, data)
  const enc = startEncounter([ownerFighter, ...companionFighters(character, ownerFighter, data)], [monsterOf(data, 1002)], 0, data)
  const merc = enc.players.find((p) => p.id === 'c1:merc') as Combatant
  const owner = enc.players.find((p) => p.id === 'c1') as Combatant
  const caster = mercenaryCaster(character, mercenarySkills(row))
  const action = { kind: 'skill', skillId: M.MS_BASH, level: 1 } as const
  const cost = skillCost(data.skill(M.MS_BASH)!, 1, merc).sp

  it('a mercenary with SP exactly equal to the cost is refused, one above is allowed', () => {
    expect(cost).toBeGreaterThan(0)
    merc.sp = cost
    expect(skillProblem(caster, merc, action, enc, data, 0)).toBe('sp')
    merc.sp = cost + 1
    expect(skillProblem(caster, merc, action, enc, data, 0)).not.toBe('sp')
  })

  it('a player with SP exactly equal to the cost is still allowed', () => {
    const bash = { kind: 'skill', skillId: 5, level: 1 } as const
    const playerCost = skillCost(data.skill(5)!, 1, owner).sp
    owner.sp = playerCost
    const own = { ...character, skills: { ...character.skills, 5: 1 } }
    expect(skillProblem(own, owner, bash, enc, data, 0)).not.toBe('sp')
    owner.sp = playerCost - 1
    expect(skillProblem(own, owner, bash, enc, data, 0)).toBe('sp')
  })
})
