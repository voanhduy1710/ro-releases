import { describe, expect, it } from 'vitest'
import '../skills/all.ts'
import { loadTestData } from '../data/test-data.ts'
import { advance } from '../engine/advance.ts'
import { applyCommand } from '../engine/commands.ts'
import { playerFighter } from '../engine/fighter.ts'
import { createNewGame } from '../engine/new-game.ts'
import { characterIn, play } from '../engine/test-kit.ts'
import type { GameEvent } from '../fight/events.ts'
import { hasSkillHandler } from '../skills/registry.ts'
import type { BuildPlan, GameState } from '../state/types.ts'
import { checkBuildPlan } from './build-plan.ts'
import { awaitingHandler, buildPlanPreset, buildPlanPresetIds, buildPlanPresets } from './build-plan-presets.ts'
import type { BuildPlanPresetId } from './build-plan-presets.ts'
import { skippedSkills } from '../skills/skip-list.ts'
import { tuning } from '../tuning.ts'
import { spendByPlan } from './build-plan.ts'
import { MAX_STAT, statRaiseCost } from './stat-points.ts'

const data = loadTestData()
const FIRST_JOB: Record<BuildPlanPresetId, string> = {
  swordman: 'Swordman',
  mage: 'Mage',
  archer: 'Archer',
  acolyte: 'Acolyte',
  merchant: 'Merchant',
  thief: 'Thief'
}
const create = (state: GameState, extra: { buildPlan?: BuildPlanPresetId | BuildPlan } = {}): GameState =>
  play(state, data, { kind: 'createCharacter', name: 'Fresh', gender: 'Male', hair: { style: 1, color: 0 }, ...extra })

describe('build plan presets', () => {
  it('there is one preset per first job', () => {
    expect([...buildPlanPresetIds].sort()).toEqual(Object.keys(buildPlanPresets).sort())
    expect(buildPlanPresetIds.map((id) => FIRST_JOB[id]).sort()).toEqual(['Acolyte', 'Archer', 'Mage', 'Merchant', 'Swordman', 'Thief'])
  })

  for (const id of buildPlanPresetIds) {
    describe(id, () => {
      const preset = buildPlanPresets[id]
      it('passes checkBuildPlan and has a name and description', () => {
        expect(checkBuildPlan(preset.plan)).toEqual({ plan: preset.plan })
        expect(preset.name.length).toBeGreaterThan(0)
        expect(preset.description.length).toBeGreaterThan(0)
      })

      it('names only skills that exist, do something today and belong to Novice or the first job', () => {
        const novice = new Set(data.skillTree('Novice')?.skills.map((s) => s.skillId))
        const job = new Set(data.skillTree(FIRST_JOB[id])?.skills.map((s) => s.skillId))
        const ownJob = new Set(data.skillTree(FIRST_JOB[id])?.skills.filter((s) => s.fromJob === FIRST_JOB[id]).map((s) => s.skillId))
        expect(job.size).toBeGreaterThan(0)
        for (const step of preset.plan.skills) {
          expect(data.skill(step.skillId), `skill ${step.skillId}`).toBeDefined()
          expect(hasSkillHandler(step.skillId) || awaitingHandler.includes(step.skillId), `handler of ${step.skillId}`).toBe(true)
          const aegis = data.skill(step.skillId)?.aegisName ?? ''
          expect(Object.hasOwn(skippedSkills, aegis), `${aegis} is on the skip list`).toBe(false)
          expect(novice.has(step.skillId) || ownJob.has(step.skillId), `tree of ${step.skillId}`).toBe(true)
          const max = data.skillTree(FIRST_JOB[id])?.skills.find((s) => s.skillId === step.skillId)?.maxLevel ?? 0
          expect(step.upTo, `level of ${step.skillId}`).toBeLessThanOrEqual(max)
        }
        expect(preset.plan.skills[0]).toEqual({ skillId: 1, upTo: 9 })
      })

      it('keeps spending to base level 99, with and without the transcendent points', () => {
        const fresh = characterIn(create(createNewGame(7), { buildPlan: id }), 'c1')
        const totalAt99 = data.statPoints.points[98] ?? 0
        for (const extra of [0, tuning.transcendentStatPoints]) {
          const start = { ...fresh, baseLevel: 99, stats: { str: 1, agi: 1, vit: 1, int: 1, dex: 1, luk: 1 }, statPoints: totalAt99 + extra, skillPoints: 0 }
          const { character: c } = spendByPlan(start, data)
          for (const stat of Object.keys(c.stats) as (keyof typeof c.stats)[]) expect(c.stats[stat]).toBeLessThanOrEqual(MAX_STAT)
          const waiting = preset.plan.stats.find((step) => c.stats[step.stat] < step.upTo)
          if (waiting !== undefined) expect(c.statPoints, `${id} +${extra}`).toBeLessThan(statRaiseCost(c.stats[waiting.stat]))
          else expect(c.statPoints, `${id} +${extra} left`).toBeLessThan(12)
        }
      })

      it('buildPlanPreset gives a copy', () => {
        const copy = buildPlanPreset(id)
        expect(copy).toEqual(preset.plan)
        expect(copy?.stats).not.toBe(preset.plan.stats)
      })
    })
  }

  it('buildPlanPreset knows nothing of an unknown id', () => {
    expect(buildPlanPreset('toString')).toBeUndefined()
    expect(buildPlanPreset('wizard')).toBeUndefined()
  })
})

describe('createCharacter with a build plan', () => {
  const start = createNewGame(7)

  it('a swordman preset gives a Novice with that plan and its 48 points spent by the first steps', () => {
    const state = create(start, { buildPlan: 'swordman' })
    const c = characterIn(state, 'c1')
    expect(c.job).toBe('Novice')
    expect(c.buildPlan).toEqual(buildPlanPresets.swordman.plan)
    // By hand, cost of raising from v is floor((v-1)/10)+2: VIT 1 to 10 is 9 raises of 2 = 18, leaving 30. STR 1 to 10 is
    // 18 more (12 left), then 10 to 11 costs 2 (10 left) and 11 to 12, 13, 14 cost 3 each (1 left). STR 15 would cost 3:
    // the step waits for it (tuning.buildPlanWaitsForCost) and nothing leaks into AGI.
    expect(c.stats).toEqual({ str: 14, agi: 1, vit: 10, int: 1, dex: 1, luk: 1 })
    expect(c.statPoints).toBe(1)
    expect(c.hp).toBe(playerFighter(c, state, data).maxHp)
    expect(c.sp).toBe(playerFighter(c, state, data).maxSp)
  })

  it('an explicit plan object works the same as the preset with the same plan', () => {
    const byPreset = create(start, { buildPlan: 'swordman' })
    const byObject = create(start, { buildPlan: buildPlanPresets.swordman.plan })
    expect(byObject).toEqual(byPreset)
  })

  it('an unknown preset or a bad plan is refused with the very same state', () => {
    const unknown = applyCommand(start, data, { kind: 'createCharacter', name: 'Fresh', gender: 'Male', hair: { style: 1, color: 0 }, buildPlan: 'wizard' as BuildPlanPresetId })
    expect(unknown.error).toMatchObject({ kind: 'invalidInput', field: 'buildPlan' })
    expect(unknown.state).toBe(start)
    const bad = applyCommand(start, data, {
      kind: 'createCharacter', name: 'Fresh', gender: 'Male', hair: { style: 1, color: 0 },
      buildPlan: { stats: [{ stat: 'str', upTo: 500 }], skills: [] }
    })
    expect(bad.error).toMatchObject({ kind: 'invalidInput', field: 'buildPlan' })
    expect(bad.state).toBe(start)
    expect(Object.keys(bad.state.characters)).toEqual([])
  })

  it('without a plan the result is the old one: an empty plan and all 48 points waiting', () => {
    const plain = create(start)
    const c = characterIn(plain, 'c1')
    expect(c.buildPlan).toEqual({ stats: [], skills: [] })
    expect(c.statPoints).toBe(48)
    const explicitEmpty = create(start, { buildPlan: { stats: [], skills: [] } })
    expect(explicitEmpty).toEqual(plain)
  })
})

describe('a fresh Novice with a preset on its starting map', () => {
  // The character is played exactly as the game creates it, with its default rules (potion, sit at low HP and SP).
  function hour(buildPlan: BuildPlanPresetId | undefined, seed: number) {
    let state = create(createNewGame(seed), buildPlan === undefined ? {} : { buildPlan })
    state = play(state, data, { kind: 'setPartyMap', partyId: 'p1', map: 'prt_fild08' })
    const events: GameEvent[] = []
    let held = 0
    for (let minutes = 0; minutes < 60; minutes += 10) {
      const result = advance(state, data, 600_000)
      events.push(...result.events)
      state = result.state
      if (state.parties.p1!.activity.kind === 'held') {
        held++
        state = play(state, data, { kind: 'resumeParty', partyId: 'p1' })
      }
    }
    return {
      state,
      deaths: events.filter((e) => e.kind === 'death' && e.id === 'c1').length,
      wipes: events.filter((e) => e.kind === 'partyWiped').length,
      held
    }
  }

  for (const id of buildPlanPresetIds) {
    for (const seed of [3, 7, 11]) {
      it(`${id}, seed ${seed}`, () => {
        const r = hour(id, seed)
        const c = characterIn(r.state, 'c1')
        expect(r.deaths).toBe(0)
        expect(r.held).toBe(0)
        expect(r.wipes).toBe(0)
        expect(c.baseLevel).toBeGreaterThanOrEqual(7)
        // Spent as it levelled: the points left cannot pay for the first step not yet reached (it waits for them).
        const waiting = buildPlanPresets[id].plan.stats.find((step) => c.stats[step.stat] < step.upTo)
        if (waiting !== undefined) expect(c.statPoints).toBeLessThan(statRaiseCost(c.stats[waiting.stat]))
        else expect(c.statPoints).toBeLessThan(12)
      })
    }
  }

  // The stage 3 situation the presets fix: a Novice with 48 unspent points and no plan.
  it('the same Novice with no build plan wipes and gets held in the hour', () => {
    const r = hour(undefined, 7)
    expect(characterIn(r.state, 'c1').statPoints).toBeGreaterThanOrEqual(48)
    // Measured (seed 7): 18 wipes, 5 holds, base level 2 after the hour; only "at least one" is pinned, as it is robust.
    expect(r.wipes).toBeGreaterThan(0)
    expect(r.held).toBeGreaterThan(0)
  })
})
