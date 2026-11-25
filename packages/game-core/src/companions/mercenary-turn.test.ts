import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { openDraft } from '../engine/draft.ts'
import { worldOver } from '../engine/fight-world.ts'
import { playerFighter } from '../engine/fighter.ts'
import { startEncounter } from '../fight/encounter.ts'
import { monsterOf } from '../fight/test-kit.ts'
import type { FightStep } from '../fight/world.ts'
import { createRng } from '../rng.ts'
import { tuning } from '../tuning.ts'
import { applyStatus } from '../statuses/engine.ts'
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

function fight(mobId: number, type: 'Swordman' | 'Archer' = 'Swordman', grade = 1) {
  const row = mercenaryRow(data, type, grade)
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

const selfStatus = (f: ReturnType<typeof fight>, skillId: number) => {
  const status = data.skill(skillId)?.status
  if (status === undefined || status === null) throw new Error(`no status for ${skillId}`)
  expect(applyStatus(f.step, f.merc, status, { source: f.merc, level: 1, durationMs: 600_000, ratePer10000: 10_000 })).toBe(true)
}

describe('mercenary Berserk is off by default (owner decision 2026-11-25, B3)', () => {
  it('Swordman 10 skips Berserk and goes on to Bowling Bash; with the switch on it Berserks first', () => {
    expect(tuning.mercenaryUsesBerserk).toBe(false)
    const f = fight(PORING, 'Swordman', 10)
    selfStatus(f, M.MER_QUICKEN)
    expect(chooseMercenarySkill(f.step, f.merc, f.caster, f.m)?.action.skillId).toBe(M.MS_BOWLINGBASH)
    Object.assign(tuning, { mercenaryUsesBerserk: true })
    try {
      expect(chooseMercenarySkill(f.step, f.merc, f.caster, f.m)?.action.skillId).toBe(M.MS_BERSERK)
    } finally {
      Object.assign(tuning, { mercenaryUsesBerserk: false })
    }
  })
})

describe('a mercenary lays a trap only when none of its traps is active (owner decision 2026-11-25, L-4)', () => {
  it('Archer 8 lays Sandman, then not again while it is on the field, and again once it is gone', () => {
    const f = fight(PORING, 'Archer', 8)
    selfStatus(f, M.MER_QUICKEN)
    const target = f.step.enc.monsters[0]!
    const provoke = data.skill(M.MER_PROVOKE)?.status
    expect(applyStatus(f.step, target, provoke!, { source: f.merc, level: 3, durationMs: 600_000, ratePer10000: 10_000 })).toBe(true)
    expect(chooseMercenarySkill(f.step, f.merc, f.caster, f.m)?.action.skillId).toBe(M.MA_SANDMAN)

    f.step.enc.zones = [
      { id: 'z1', skillId: 119, level: 3, ownerId: f.merc.id, side: 'party', covers: 'all', targetId: null, row: null, endsAtMs: 600_000, tickMs: 1000, nextTickAtMs: 1000, hitsLeft: 1 }
    ]
    expect(data.skill(119)?.flags).toContain('IsTrap')
    expect(chooseMercenarySkill(f.step, f.merc, f.caster, f.m)).toBeNull()

    // Someone else's trap does not count; its own gone, it lays another.
    f.step.enc.zones = [{ ...f.step.enc.zones[0]!, ownerId: 'c1' }]
    expect(chooseMercenarySkill(f.step, f.merc, f.caster, f.m)?.action.skillId).toBe(M.MA_SANDMAN)
    f.step.enc.zones = []
    expect(chooseMercenarySkill(f.step, f.merc, f.caster, f.m)?.action.skillId).toBe(M.MA_SANDMAN)
  })
})
