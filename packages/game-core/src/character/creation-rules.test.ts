import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { applyCommand } from '../engine/commands.ts'
import { createNewGame } from '../engine/new-game.ts'
import { advance } from '../engine/advance.ts'
import { debugGame, play } from '../engine/test-kit.ts'
import { deepFreeze } from '../fight/test-kit.ts'
import { packText } from '../save/pack.ts'
import { parseSave, serializeSave } from '../save/serialize.ts'
import { creationProblem, startingStatsProblem } from './creation-rules.ts'
import { buildPlanPreset } from './build-plan-presets.ts'
import { CURRENT_SAVE_VERSION } from '../save/migrate.ts'

const data = loadTestData()
const stats = { str: 5, agi: 5, vit: 5, int: 5, dex: 5, luk: 5 }
const make = { kind: 'createCharacter', name: 'Manual', gender: 'Female', hair: { style: 1, color: 0 }, startingStats: stats, buildPlan: 'mage' } as const

describe('manual starting allocation (owner 2026-12-01)', () => {
  it('copies the hand stats, fills HP/SP, keeps the preset for future earnings and spends only those after a level up', () => {
    const state = play(deepFreeze(createNewGame(1)), data, make)
    expect(state.characters.c1).toMatchObject({ stats, statPoints: 0, buildPlan: buildPlanPreset('mage') })
    expect(state.characters.c1!.hp).toBeGreaterThan(1)
    expect(state.characters.c1!.stats).not.toBe(stats)
    expect(startingStatsProblem(stats)).toBeNull()
    const farming = play(state, data, { kind: 'setPartyMap', partyId: 'p1', map: 'prt_fild08' })
    const later = advance(farming, data, 10 * 60_000).state.characters.c1!
    expect(later.baseLevel).toBeGreaterThan(1)
    expect(later.stats.vit).toBeGreaterThan(5) // Mage preset's first future target is VIT 10.
    expect(later.stats.str).toBe(5)
  })

  it('uses progressive reference costs, with a minimum of 1, integers, budget and full-allocation checks', () => {
    expect(startingStatsProblem({ str: 17, agi: 6, vit: 1, int: 1, dex: 1, luk: 1 })).toBeNull() // 38 + 10
    for (const bad of [null, [], {}, { ...stats, str: 0 }, { ...stats, str: -1 }, { ...stats, str: 1.5 }, { ...stats, str: NaN }, { ...stats, str: Infinity }, { ...stats, str: 100 }, { ...stats, str: 4 }, { ...stats, str: 6 }]) {
      const before = deepFreeze(createNewGame(4))
      const result = applyCommand(before, data, { ...make, startingStats: bad } as never)
      expect(result.error, JSON.stringify(bad)).toMatchObject({ kind: 'invalidInput', field: 'startingStats' })
      expect(result.state).toBe(before)
    }
  })

  it('accepts a 1-point remainder no raise can use, keeping it unspent, and stores only the six stats', () => {
    const odd = { str: 12, agi: 4, vit: 10, int: 1, dex: 1, luk: 1 } // 23 + 6 + 18 = 47: every next raise costs 2+
    expect(startingStatsProblem(odd)).toBeNull()
    const made = play(createNewGame(1), data, { ...make, startingStats: { ...odd, extra: 5 } as never }).characters.c1!
    expect(made.stats).toEqual(odd)
    expect(made.statPoints).toBe(1)
  })

  it('keeps the omitted allocation as the legacy all-1 grant, without running a preset at creation', () => {
    const { startingStats: _, ...legacy } = make
    const made = play(createNewGame(1), data, legacy).characters.c1!
    expect(made.stats).toEqual({ str: 1, agi: 1, vit: 1, int: 1, dex: 1, luk: 1 })
    expect(made.statPoints).toBe(48)
  })
})

describe('character progression gate (owner 2026-12-01)', () => {
  it('allows the first; refuses another below 30 without side effects; allows at 30 with any existing character', () => {
    expect(creationProblem(createNewGame(1))).toBeNull()
    let state = play(debugGame(), data, make, { kind: 'debugSetLevel', characterId: 'c1', baseLevel: 29, jobLevel: 1 })
    const refused = applyCommand(deepFreeze(state), data, make)
    expect(refused.state).toBe(state)
    expect(refused.error).toMatchObject({ kind: 'rule', rule: 'characterProgression', message: 'Reach base level 30 with a character first.' })
    state = play(state, data, { kind: 'debugSetLevel', characterId: 'c1', baseLevel: 30, jobLevel: 1 }, make, make)
    expect(Object.keys(state.characters)).toHaveLength(3)
    expect(state.characters.c2!.baseLevel).toBe(1)
  })

  it('loads old v4 rosters unchanged, including several low-level characters, and round trips manual stats', () => {
    const first = play(createNewGame(1), data, make)
    const old = JSON.parse(JSON.stringify(first))
    old.characters.c2 = { ...old.characters.c1, id: 'c2', partyId: null }
    old.nextIds.character = 3
    const loaded = parseSave(packText(JSON.stringify(old)))
    expect('error' in loaded).toBe(false)
    if ('error' in loaded) throw new Error(loaded.detail)
    expect(loaded.state.version).toBe(CURRENT_SAVE_VERSION)
    expect(Object.keys(loaded.state.characters)).toEqual(['c1', 'c2'])
    expect(creationProblem(loaded.state)).toContain('30')
    const again = parseSave(serializeSave(loaded.state))
    expect('error' in again).toBe(false)
    if (!('error' in again)) expect(again.state).toEqual(loaded.state)
  })
})
