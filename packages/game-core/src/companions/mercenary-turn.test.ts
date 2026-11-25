import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { openDraft } from '../engine/draft.ts'
import { worldOver } from '../engine/fight-world.ts'
import { playerFighter } from '../engine/fighter.ts'
import { startEncounter } from '../fight/encounter.ts'
import { monsterOf } from '../fight/test-kit.ts'
import type { FightStep } from '../fight/world.ts'
import { createRng } from '../rng.ts'
import type { Combatant } from '../state/types.ts'
import { MERCENARY_SKILL as M } from '../skills/mercenary-ids.ts'
import '../skills/all.ts'
import { companionFighters } from './combatant.ts'
import { MERCENARY_CONTRACT_MS, mercenaryRow } from './mercenary.ts'
import { chooseMercenarySkill, mercenaryCaster } from './mercenary-turn.ts'
import { gameWith, withCharacter } from './test-kit.ts'
import { mercenarySkills } from './combatant.ts'

const data = loadTestData()
const PORING = 1002

function fight(mobId: number) {
  const row = mercenaryRow(data, 'Swordman', 1)
  if (row === undefined) throw new Error('no row')
  const m = { mercId: row.id, hp: row.hp, sp: row.sp, contractEndsAtMs: MERCENARY_CONTRACT_MS, kills: 0 }
  const state = withCharacter(gameWith(data), 'c1', { baseLevel: 50, mercenary: m })
  const draft = openDraft(state)
  const character = draft.state.characters.c1!
  const ownerFighter = playerFighter(character, draft.state, data)
  const enc = startEncounter([ownerFighter, ...companionFighters(character, ownerFighter, data)], [monsterOf(data, mobId)], 0, data)
  const step: FightStep = { enc, rng: createRng(7), data, atMs: 0, partyId: 'p1', events: [], world: worldOver(draft, data) }
  const merc = enc.players.find((p) => p.id === 'c1:merc') as Combatant
  const caster = mercenaryCaster(character, mercenarySkills(row))
  return { step, merc, caster, m }
}

describe('mercenary status skills skip targets the status cannot land on', () => {
  it('Decrease AGI is chosen on a Poring but not on a boss that is status-immune', () => {
    const normal = fight(PORING)
    expect(chooseMercenarySkill(normal.step, normal.merc, normal.caster, normal.m)?.action.skillId).toBe(M.MER_DECAGI)

    const GOLDEN_THIEF_BUG = 1086
    expect(data.mob(GOLDEN_THIEF_BUG)?.immunities.statusEffects).toBe(true)
    const boss = fight(GOLDEN_THIEF_BUG)
    expect(data.status('DecreaseAgi')?.flags).toContain('BossResist')
    expect(chooseMercenarySkill(boss.step, boss.merc, boss.caster, boss.m)?.action.skillId).not.toBe(M.MER_DECAGI)
  })
})
