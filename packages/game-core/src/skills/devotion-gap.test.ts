import { describe, expect, it } from 'vitest'
import { companionFighters } from '../companions/combatant.ts'
import { MERCENARY_CONTRACT_MS, mercenaryRow } from '../companions/mercenary.ts'
import { gameWith, withCharacter } from '../companions/test-kit.ts'
import { loadTestData } from '../data/test-data.ts'
import { openDraft } from '../engine/draft.ts'
import { worldOver } from '../engine/fight-world.ts'
import { playerFighter } from '../engine/fighter.ts'
import { startEncounter } from '../fight/encounter.ts'
import { monsterOf } from '../fight/test-kit.ts'
import type { FightStep } from '../fight/world.ts'
import { createRng } from '../rng.ts'
import type { Combatant } from '../state/types.ts'
import { hasStatus } from '../statuses/engine.ts'
import './all.ts'
import { MERCENARY_SKILL as M } from './mercenary-ids.ts'
import { skillHandler } from './registry.ts'

const data = loadTestData()

// devotion_level_difference is 10 (conf/battle/skill.conf:206, battle.cpp:8469; sacrifice.cpp:32, mercenary_sacrifice.cpp:29).
describe('Devotion level gap by a mercenary', () => {
  it('accepts a gap of 10 and refuses 11, in usableOn and in use', () => {
    const row = mercenaryRow(data, 'Lancer', 3)
    if (row === undefined) throw new Error('no Lancer 3')
    const mercenary = { mercId: row.id, hp: row.hp, sp: row.sp, contractEndsAtMs: MERCENARY_CONTRACT_MS, kills: 0 }
    const state = withCharacter(gameWith(data), 'c1', { baseLevel: 50, mercenary })
    const draft = openDraft(state)
    const character = draft.state.characters.c1
    if (character === undefined) throw new Error('no c1')
    const ownerFighter = playerFighter(character, draft.state, data)
    const enc = startEncounter([ownerFighter, ...companionFighters(character, ownerFighter, data)], [monsterOf(data, 1002)], 0, data)
    const step: FightStep = { enc, rng: createRng(7), data, atMs: 0, partyId: 'p1', events: [], world: worldOver(draft, data) }
    const owner = enc.players.find((p) => p.id === 'c1') as Combatant
    const merc = enc.players.find((p) => p.id === 'c1:merc') as Combatant
    const handler = skillHandler(M.ML_DEVOTION)!
    const skill = data.skill(M.ML_DEVOTION)!
    const ctx = { step, enc, data, rng: step.rng, caster: merc, target: owner, skill, level: 1, nowMs: 0, emit: () => {} }

    merc.level = owner.level + 11
    expect(handler.usableOn?.(merc, owner, enc, 1, undefined, data)).toBe(false)
    handler.use(ctx)
    expect(hasStatus(owner, 'Devotion')).toBe(false)

    merc.level = owner.level + 10
    expect(handler.usableOn?.(merc, owner, enc, 1, undefined, data)).toBe(true)
    handler.use(ctx)
    expect(hasStatus(owner, 'Devotion')).toBe(true)
  })
})
