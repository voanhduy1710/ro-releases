import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { applyCommand } from '../engine/commands.ts'
import { openDraft } from '../engine/draft.ts'
import { worldOver } from '../engine/fight-world.ts'
import { homunculusRow, newHomunculus } from './homunculus.ts'
import { LEARN_INTIMACY_SCALE, learnableHomunculusSkills } from './homunculus-skills.ts'
import { gameWith, withCharacter } from './test-kit.ts'
import type { Homunculus } from './types.ts'
import { upkeep } from './upkeep.ts'
import { parseSave, serializeSave } from '../save/serialize.ts'
import { CURRENT_SAVE_VERSION } from '../save/migrate.ts'

const data = loadTestData()
const HEALING_TOUCH = 8001
const URGENT_ESCAPE = 8002
const BRAIN_SURGERY = 8003
const MENTAL_CHARGE = 8004
const CAPRICE = 8013

function lif(change: Partial<Homunculus> = {}): Homunculus {
  const row = homunculusRow(data, 'Lif')
  if (row === undefined) throw new Error('no Lif')
  return { ...newHomunculus(row, 0), ...change }
}
const owning = (h: Homunculus | null) => withCharacter(gameWith(data), 'c1', { job: 'Alchemist', baseLevel: 50, homunculus: h })
const learn = (h: Homunculus | null, skillId: number) => applyCommand(owning(h), data, { kind: 'learnHomunculusSkill', characterId: 'c1', skillId })

describe('learnHomunculusSkill (hom_skillup, homunculus.cpp:448-475; hom_calc_skilltree_sub, 319-358)', () => {
  it('keeps an unlearned fourth skill earned without points after intimacy falls and a v4 save reload', () => {
    const h = lif({ evolved: true, intimacy: 91_000, skillPoints: 0, nextHungerAtMs: 1000 })
    const recorded = upkeep(owning(h), data, 0, 1000).state
    expect(recorded.characters.c1!.homunculus!.unlockedSkills).toContain(MENTAL_CHARGE)
    const fallen = withCharacter(recorded, 'c1', { homunculus: { ...recorded.characters.c1!.homunculus!, intimacy: 1000, skillPoints: 1 } })
    const loaded = parseSave(serializeSave(fallen))
    if (!('state' in loaded)) throw new Error('save failed')
    expect(loaded.state.version).toBe(CURRENT_SAVE_VERSION)
    expect(applyCommand(loaded.state, data, { kind: 'learnHomunculusSkill', characterId: 'c1', skillId: MENTAL_CHARGE }).error).toBeNull()
    expect(h.unlockedSkills).toBeUndefined()
  })

  it('records the unlock before a skill in a fight lowers intimacy', () => {
    const draft = openDraft(owning(lif({ evolved: true, intimacy: 91_000, skillPoints: 1 })))
    worldOver(draft, data).setHomunculusIntimacy!('c1', 1000)
    expect(draft.state.characters.c1!.homunculus).toMatchObject({ intimacy: 1000, unlockedSkills: [MENTAL_CHARGE] })
    expect(applyCommand(draft.state, data, { kind: 'learnHomunculusSkill', characterId: 'c1', skillId: MENTAL_CHARGE }).error).toBeNull()
  })

  it('loads old v4 saves without an unlock marker and derives safe current gates', () => {
    const old = owning(lif({ evolved: true, intimacy: 1000, skillPoints: 1 }))
    const loaded = parseSave(serializeSave(old))
    if (!('state' in loaded)) throw new Error('save failed')
    expect(loaded.state.characters.c1!.homunculus!.unlockedSkills).toBeUndefined()
    expect(applyCommand(loaded.state, data, { kind: 'learnHomunculusSkill', characterId: 'c1', skillId: MENTAL_CHARGE }).error).toMatchObject({ rule: 'intimacyTooLow' })
  })

  it.each([null, [0], [1.5], [8004, 8004], ['8004']])('rejects invalid saved unlock markers %j', value => {
    const state = owning(lif())
    Object.assign(state.characters.c1!.homunculus!, { unlockedSkills: value })
    expect(parseSave(serializeSave(state))).toMatchObject({ error: 'invalid' })
  })
  it('spends a point for one level of a skill of its tree', () => {
    const result = learn(lif({ skillPoints: 2 }), HEALING_TOUCH)
    expect(result.error).toBeNull()
    expect(result.state.characters.c1?.homunculus).toMatchObject({ skills: { [HEALING_TOUCH]: 1 }, skillPoints: 1 })
    const again = applyCommand(result.state, data, { kind: 'learnHomunculusSkill', characterId: 'c1', skillId: HEALING_TOUCH })
    expect(again.state.characters.c1?.homunculus).toMatchObject({ skills: { [HEALING_TOUCH]: 2 }, skillPoints: 0 })
  })

  it('is refused without a skill point', () => {
    expect(learn(lif({ skillPoints: 0 }), HEALING_TOUCH).error).toMatchObject({ kind: 'rule', rule: 'noSkillPoints' })
  })

  it('is refused before the prerequisite: Urgent Escape needs Healing Touch 3, Brain Surgery needs it at 5 (homunculus_db.yml:113-124)', () => {
    expect(learn(lif({ skillPoints: 5, skills: { [HEALING_TOUCH]: 2 } }), URGENT_ESCAPE).error).toMatchObject({ rule: 'prerequisite' })
    expect(learn(lif({ skillPoints: 5, skills: { [HEALING_TOUCH]: 3 } }), URGENT_ESCAPE).error).toBeNull()
    expect(learn(lif({ skillPoints: 5, skills: { [HEALING_TOUCH]: 4 } }), BRAIN_SURGERY).error).toMatchObject({ rule: 'prerequisite' })
    expect(learn(lif({ skillPoints: 5, skills: { [HEALING_TOUCH]: 5 } }), BRAIN_SURGERY).error).toBeNull()
  })

  it('refuses the 4th skill before evolution, then below intimacy 910.00 (91,000), and learns it at 910.00 evolved', () => {
    expect(learn(lif({ skillPoints: 5, intimacy: 100_000 }), MENTAL_CHARGE).error).toMatchObject({ rule: 'needsEvolution' })
    // RequiredIntimacy 910 is kept times 100 (homunculus.cpp:1926) and compared with `<` (homunculus.cpp:337).
    expect(LEARN_INTIMACY_SCALE).toBe(100)
    expect(learn(lif({ skillPoints: 5, evolved: true, intimacy: 90_999 }), MENTAL_CHARGE).error).toMatchObject({ rule: 'intimacyTooLow' })
    const ok = learn(lif({ skillPoints: 5, evolved: true, intimacy: 91_000 }), MENTAL_CHARGE)
    expect(ok.error).toBeNull()
    expect(ok.state.characters.c1?.homunculus?.skills).toEqual({ [MENTAL_CHARGE]: 1 })
  })

  it('a skill once known is raised without the tree checks again (hom_skillup reads only the known skill)', () => {
    const known = lif({ skillPoints: 1, evolved: true, intimacy: 1000, skills: { [MENTAL_CHARGE]: 1 } })
    expect(learn(known, MENTAL_CHARGE).state.characters.c1?.homunculus?.skills).toEqual({ [MENTAL_CHARGE]: 2 })
  })

  it('stops at the tree maximum and refuses a skill of another kind', () => {
    expect(learn(lif({ skillPoints: 1, skills: { [HEALING_TOUCH]: 5 } }), HEALING_TOUCH).error).toMatchObject({ rule: 'maxLevel' })
    expect(learn(lif({ skillPoints: 1 }), CAPRICE).error).toMatchObject({ rule: 'notInTree' })
  })

  it('is refused with no homunculus, a dead one or an unknown character', () => {
    expect(learn(null, HEALING_TOUCH).error).toMatchObject({ rule: 'noHomunculus' })
    expect(learn(lif({ skillPoints: 1, alive: false }), HEALING_TOUCH).error).toMatchObject({ rule: 'homunculusDead' })
    expect(applyCommand(owning(lif()), data, { kind: 'learnHomunculusSkill', characterId: 'nobody', skillId: HEALING_TOUCH }).error).toMatchObject({ kind: 'unknownCharacter' })
  })

  it('lists the tree with what blocks each skill', () => {
    const rows = learnableHomunculusSkills(lif({ skillPoints: 1, skills: { [HEALING_TOUCH]: 3 } }), data)
    expect(rows.map((row) => [row.skillId, row.level, row.maxLevel, row.problem])).toEqual([
      [HEALING_TOUCH, 3, 5, null],
      [URGENT_ESCAPE, 0, 5, null],
      [BRAIN_SURGERY, 0, 5, 'prerequisite'],
      [MENTAL_CHARGE, 0, 3, 'needsEvolution']
    ])
  })
})
