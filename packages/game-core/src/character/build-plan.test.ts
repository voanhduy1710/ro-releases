import { describe, expect, it } from 'vitest'
import '../skills/all.ts'
import { loadTestData } from '../data/test-data.ts'
import { applyCommand } from '../engine/commands.ts'
import { grantExp } from '../engine/grant-exp.ts'
import { addCharacter, characterIn, debugGame } from '../engine/test-kit.ts'
import { hasSkillHandler } from '../skills/registry.ts'
import type { BuildPlan, Character } from '../state/types.ts'
import { MAX_PLAN_SKILL_LEVEL, checkBuildPlan, spendByPlan, spentNothing } from './build-plan.ts'
import { createCharacter } from './create.ts'
import { isRuleError } from './rule-error.ts'
import { learnSkill } from './skill-points.ts'
import { tuning } from '../tuning.ts'

const data = loadTestData()
const id = (name: string): number => data.skillByName(name)?.id ?? -1
const BASIC = id('NV_BASIC')
const BASH = id('SM_BASH')
const PROVOKE = id('SM_PROVOKE')

const novice = createCharacter({ id: 'c1', name: 'Aya', gender: 'Male', hair: { style: 1, color: 1 } })
const swordman: Character = { ...novice, job: 'Swordman', jobLevel: 40, skillPoints: 12, skills: { [BASIC]: 9 } }
const plan = (stats: BuildPlan['stats'], skills: BuildPlan['skills'] = []): BuildPlan => ({ stats, skills })

describe('spendByPlan', () => {
  it('spends nothing for an empty plan', () => {
    const result = spendByPlan(novice, data)
    expect(result.character).toBe(novice)
    expect(result.spent).toEqual({ stats: {}, skills: {} })
  })

  it('raises STR to 9 for a fresh Novice and keeps the rest of its 48 points', () => {
    expect(novice.statPoints).toBe(48)
    const result = spendByPlan({ ...novice, buildPlan: plan([{ stat: 'str', upTo: 9 }]) }, data)
    expect(result.character.stats.str).toBe(9)
    expect(result.character.statPoints).toBe(32)
    expect(result.spent.stats).toEqual({ str: 8 })
  })

  it('spends whole points only and keeps the remainder', () => {
    const c: Character = { ...novice, statPoints: 11, buildPlan: plan([{ stat: 'str', upTo: 99 }]) }
    const result = spendByPlan(c, data)
    // Raises from 1 cost 2 each up to 10: 5 raises = 10 points, 1 point left, not enough for another.
    expect(result.character.stats.str).toBe(6)
    expect(result.character.statPoints).toBe(1)
  })

  it('moves on to the next step when a target is reached', () => {
    const c: Character = { ...novice, buildPlan: plan([{ stat: 'str', upTo: 3 }, { stat: 'dex', upTo: 4 }]) }
    const result = spendByPlan(c, data)
    expect(result.character.stats.str).toBe(3)
    expect(result.character.stats.dex).toBe(4)
  })

  it('learns skills in order: Bash 10 then Provoke gets the rest', () => {
    const c: Character = { ...swordman, buildPlan: plan([], [{ skillId: BASH, upTo: 10 }, { skillId: PROVOKE, upTo: 5 }]) }
    const result = spendByPlan(c, data)
    expect(result.character.skills[BASH]).toBe(10)
    expect(result.character.skills[PROVOKE]).toBe(2)
    expect(result.character.skillPoints).toBe(0)
    expect(result.spent.skills).toEqual({ [BASH]: 10, [PROVOKE]: 2 })
  })

  it('skips a skill step the job lacks and uses the next step', () => {
    const mage: Character = { ...novice, job: 'Mage', jobLevel: 40, skillPoints: 5, skills: { [BASIC]: 9 } }
    const result = spendByPlan({ ...mage, buildPlan: plan([], [{ skillId: BASH, upTo: 10 }, { skillId: BASIC, upTo: 10 }]) }, data)
    expect(result.character.skills[BASH]).toBeUndefined()
    expect(result.character.skillPoints).toBe(5)
    expect(result.character.buildPlan.skills).toHaveLength(2)
  })

  it('skips a skill with no handler and uses the next step', () => {
    // Sight has a handler since stage 5; Teleport (no map to teleport on) stays unregistered.
    const RUWACH = 24
    const TELEPORT = 26
    const HEAL = 28
    const acolyte: Character = { ...novice, job: 'Acolyte', jobLevel: 40, skillPoints: 5, skills: { [BASIC]: 9, [RUWACH]: 1 } }
    // Guard: when Teleport gets a handler this test must fail loudly. Pick another unhandled skill the job can learn then.
    expect(hasSkillHandler(TELEPORT)).toBe(false)
    expect(isRuleError(learnSkill(acolyte, TELEPORT, data))).toBe(false)
    const result = spendByPlan({ ...acolyte, buildPlan: plan([], [{ skillId: TELEPORT, upTo: 1 }, { skillId: HEAL, upTo: 2 }]) }, data)
    expect(result.character.skills[TELEPORT]).toBeUndefined()
    expect(result.character.skills[HEAL]).toBe(2)
  })

  it('waits for a stat it cannot afford yet instead of leaking points into the next step', () => {
    const str50: Character = { ...novice, stats: { ...novice.stats, str: 50 }, statPoints: 4, buildPlan: plan([{ stat: 'str', upTo: 99 }, { stat: 'dex', upTo: 99 }]) }
    const kept = spendByPlan(str50, data)
    expect(kept.character.stats).toEqual(str50.stats)
    expect(kept.character.statPoints).toBe(4)
    expect(spentNothing(kept.spent)).toBe(true)
    const paid = spendByPlan({ ...str50, statPoints: 6 }, data)
    expect(paid.character.stats.str).toBe(51)
    expect(paid.character.statPoints).toBe(0)
  })

  it('with buildPlanWaitsForCost off, an unaffordable stat step is passed over', () => {
    const str50: Character = { ...novice, stats: { ...novice.stats, str: 50 }, statPoints: 4, buildPlan: plan([{ stat: 'str', upTo: 99 }, { stat: 'dex', upTo: 99 }]) }
    const result = spendByPlan(str50, data, { waitsForCost: false })
    expect(result.character.stats.str).toBe(50)
    expect(result.character.stats.dex).toBeGreaterThan(novice.stats.dex)
  })

  it('still spends skill points while a stat step waits', () => {
    const c: Character = {
      ...swordman,
      stats: { ...swordman.stats, str: 50 },
      statPoints: 4,
      buildPlan: plan([{ stat: 'str', upTo: 99 }], [{ skillId: BASH, upTo: 3 }])
    }
    const result = spendByPlan(c, data)
    expect(result.character.statPoints).toBe(4)
    expect(result.character.skills[BASH]).toBe(3)
  })

  it('tolerates a plan with missing or non-array lists', () => {
    const broken = { ...novice, buildPlan: {} as unknown as BuildPlan }
    const result = spendByPlan(broken, data)
    expect(result.spent).toEqual({ stats: {}, skills: {} })
    const half = { ...novice, buildPlan: { stats: [{ stat: 'str', upTo: 3 }], skills: 'x' } as unknown as BuildPlan }
    expect(spendByPlan(half, data).character.stats.str).toBe(3)
  })
})

describe('checkBuildPlan', () => {
  it('copies a good plan and refuses bad shapes', () => {
    const good = plan([{ stat: 'str', upTo: 60 }], [{ skillId: BASH, upTo: 10 }])
    expect(checkBuildPlan(good)).toEqual({ plan: good })
    const bad: unknown[] = [
      null,
      {},
      { stats: [{ stat: 'luck', upTo: 5 }], skills: [] },
      { stats: [{ stat: 'str', upTo: 100 }], skills: [] },
      { stats: [{ stat: 'str', upTo: 1.5 }], skills: [] },
      { stats: [], skills: [{ skillId: 'x', upTo: 1 }] },
      { stats: [], skills: [{ skillId: 1, upTo: 0 }] },
      { stats: [], skills: [{ skillId: 0, upTo: 1 }] },
      { stats: [], skills: [{ skillId: -5, upTo: 1 }] }
    ]
    for (const one of bad) expect('problem' in checkBuildPlan(one)).toBe(true)
  })

  it('caps the length of both lists', () => {
    const stats = (n: number): BuildPlan['stats'] => Array.from({ length: n }, () => ({ stat: 'str' as const, upTo: 5 }))
    const skills = (n: number): BuildPlan['skills'] => Array.from({ length: n }, () => ({ skillId: BASH, upTo: 5 }))
    expect('plan' in checkBuildPlan(plan(stats(tuning.maxBuildPlanStatSteps), skills(tuning.maxBuildPlanSkillSteps)))).toBe(true)
    expect('problem' in checkBuildPlan(plan(stats(tuning.maxBuildPlanStatSteps + 1)))).toBe(true)
    expect('problem' in checkBuildPlan(plan([], skills(tuning.maxBuildPlanSkillSteps + 1)))).toBe(true)
    expect(MAX_PLAN_SKILL_LEVEL).toBe(99)
  })
})

describe('build plan commands', () => {
  it('setBuildPlan stores the plan, spends waiting points and refuses a bad plan', () => {
    const { state, id: cid } = addCharacter(debugGame(), data, { job: 'Novice', baseLevel: 1, jobLevel: 1 })
    const before = characterIn(state, cid)
    const bad = applyCommand(state, data, { kind: 'setBuildPlan', characterId: cid, plan: plan([{ stat: 'str', upTo: 500 }]) })
    expect(bad.error?.kind).toBe('invalidInput')
    expect(bad.state).toBe(state)
    const ok = applyCommand(state, data, { kind: 'setBuildPlan', characterId: cid, plan: plan([{ stat: 'str', upTo: 9 }]) })
    expect(ok.error).toBeNull()
    const after = characterIn(ok.state, cid)
    expect(after.stats.str).toBe(9)
    expect(after.statPoints).toBe(before.statPoints - 16)
    expect(applyCommand(state, data, { kind: 'setBuildPlan', characterId: 'nope', plan: plan([]) }).error?.kind).toBe('unknownCharacter')
  })

  it('copyBuildPlan gives an equal plan and leaves the stats alone when nothing is waiting', () => {
    const first = addCharacter(debugGame(), data, { job: 'Swordman', baseLevel: 1, jobLevel: 1 })
    const second = addCharacter(first.state, data, { job: 'Swordman', baseLevel: 1, jobLevel: 1 })
    const a = first.id
    const b = second.id
    const wanted = plan([], [{ skillId: BASH, upTo: 10 }])
    const state = applyCommand(second.state, data, { kind: 'setBuildPlan', characterId: a, plan: wanted }).state
    const statsBefore = characterIn(state, b).stats
    const result = applyCommand(state, data, { kind: 'copyBuildPlan', fromCharacterId: a, toCharacterId: b })
    expect(result.error).toBeNull()
    expect(characterIn(result.state, b).buildPlan).toEqual(wanted)
    expect(characterIn(result.state, b).buildPlan).not.toBe(characterIn(result.state, a).buildPlan)
    expect(characterIn(result.state, b).stats).toEqual(statsBefore)
  })

  it('spends the points of a level up and reports pointsSpent', () => {
    const { state, id: cid } = addCharacter(debugGame(), data, { job: 'Novice', baseLevel: 1, jobLevel: 1 })
    const planned = applyCommand(state, data, { kind: 'setBuildPlan', characterId: cid, plan: plan([{ stat: 'agi', upTo: 99 }]) }).state
    const before = characterIn(planned, cid)
    const { state: after, events } = grantExp(planned, data, cid, 1_000_000, 0)
    const c = characterIn(after, cid)
    expect(c.baseLevel).toBeGreaterThan(1)
    expect(c.stats.agi).toBeGreaterThan(before.stats.agi)
    expect(events.filter((event) => event.kind === 'pointsSpent')).toHaveLength(1)
  })

  it('a level up with an empty plan reports no pointsSpent', () => {
    const { state, id: cid } = addCharacter(debugGame(), data, { job: 'Novice', baseLevel: 1, jobLevel: 1 })
    const { state: after, events } = grantExp(state, data, cid, 1_000_000, 0)
    expect(characterIn(after, cid).baseLevel).toBeGreaterThan(1)
    expect(events.some((event) => event.kind === 'levelUp')).toBe(true)
    expect(events.filter((event) => event.kind === 'pointsSpent')).toHaveLength(0)
  })
})
