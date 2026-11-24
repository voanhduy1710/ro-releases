import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { applyCommand } from '../engine/commands.ts'
import { createNewGame } from '../engine/new-game.ts'
import type { GameState } from '../state/types.ts'
import { fromVersion2 } from './migrate-v2.ts'
import { packText } from './pack.ts'
import { parseSave } from './serialize.ts'
import { shapeProblem } from './validate.ts'

const data = loadTestData()

/** A game with two characters, as `createCharacter` makes them (without the stage 5 fields). */
function twoCharacters(): GameState {
  let state = createNewGame(3)
  for (const name of ['Robin', 'Bjorn']) {
    const made = applyCommand(state, data, { kind: 'createCharacter', name, gender: 'Female', hair: { style: 1, color: 0 } })
    if (made.error !== null) throw new Error(made.error.message)
    state = made.state
  }
  return state
}

function load(save: unknown): GameState {
  const loaded = parseSave(packText(JSON.stringify(save)))
  if ('error' in loaded) throw new Error(`${loaded.error}: ${loaded.detail}`)
  return loaded.state
}

describe('fromVersion2: job change fields (stage 5 Task 14)', () => {
  it('gives every character jobChange, rebornFrom and copiedSkill of null and keeps values already there', () => {
    const old = {
      version: 2,
      parties: {},
      characters: { c1: { id: 'c1' }, c2: { id: 'c2', jobChange: { toJob: 'Knight', readyAtMs: 9 }, rebornFrom: 'Knight' }, c3: 7 }
    }
    const copy = structuredClone(old)
    // The same step also adds the companion fields (stage 6, save/migrate-v2-companions.test.ts).
    const companions = { petId: null, homunculus: null, mercenary: null, mercenaryOrder: null, mercenaryLoyalty: { Archer: 0, Lancer: 0, Swordman: 0 } }
    expect((fromVersion2(old) as typeof old).characters).toEqual({
      c1: { ...companions, id: 'c1', jobChange: null, rebornFrom: null, copiedSkill: null },
      c2: { ...companions, id: 'c2', jobChange: { toJob: 'Knight', readyAtMs: 9 }, rebornFrom: 'Knight', copiedSkill: null },
      c3: 7
    })
    expect(old).toEqual(copy)
  })

  it('loads a version 2 save with the fields filled', () => {
    const old: any = structuredClone(twoCharacters())
    old.version = 2
    for (const party of Object.values<any>(old.parties)) delete party.useKafra
    const state = load(old)
    expect(state.version).toBe(4)
    for (const character of Object.values(state.characters)) {
      expect([character.jobChange, character.rebornFrom, character.copiedSkill]).toEqual([null, null, null])
    }
    expect(shapeProblem(state)).toBeNull()
  })

  it('loads a version 3 save written before the fields existed: they read as left out', () => {
    const state = load(twoCharacters())
    expect(state.characters.c1?.jobChange ?? null).toBeNull()
    expect(shapeProblem(state)).toBeNull()
  })

  it('is refused by the shape check when a field has the wrong shape', () => {
    const broken = (changes: Record<string, unknown>): string | null => {
      const copy: any = structuredClone(twoCharacters())
      Object.assign(copy.characters.c1, changes)
      return shapeProblem(copy)
    }
    expect(broken({ jobChange: null, rebornFrom: null, copiedSkill: null })).toBeNull()
    expect(broken({ jobChange: { toJob: 'Knight', readyAtMs: 5 }, rebornFrom: 'Knight', copiedSkill: { skillId: 5, level: 10 } })).toBeNull()
    expect(broken({ jobChange: 'Knight' })).toBe('characters.c1.jobChange: expected an object or null')
    expect(broken({ jobChange: { toJob: 'Knight' } })).toBe('characters.c1.jobChange.readyAtMs: expected a whole number of 0 or more')
    expect(broken({ jobChange: { readyAtMs: 5 } })).toBe('characters.c1.jobChange.toJob: expected text')
    expect(broken({ rebornFrom: 3 })).toBe('characters.c1.rebornFrom: expected text or null')
    expect(broken({ copiedSkill: { skillId: 'x', level: 1 } })).toBe('characters.c1.copiedSkill.skillId: expected a number')
  })
})
