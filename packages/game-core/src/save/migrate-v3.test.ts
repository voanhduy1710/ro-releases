import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { applyCommand } from '../engine/commands.ts'
import { createNewGame } from '../engine/new-game.ts'
import { deepFreeze } from '../fight/test-kit.ts'
import { PLAGIARISM_ID } from '../skills/plagiarism.ts'
import type { GameState } from '../state/types.ts'
import { CURRENT_SAVE_VERSION, migrations } from './migrate.ts'
import { fromVersion3 } from './migrate-v3.ts'
import { packText } from './pack.ts'
import { parseSave, serializeSave } from './serialize.ts'
import { shapeProblem } from './validate.ts'

const data = loadTestData()
const BASH = 5
const plain = { endsAtMs: 5000, level: 2 }
const filled = { ...plain, sourceId: null, vals: [], nextTickAtMs: null }

/** A game with one character holding a plain Blessing and a Plagiarism copy above its Plagiarism level. */
function oldGame(): GameState {
  const made = applyCommand(createNewGame(5), data, { kind: 'createCharacter', name: 'Robin', gender: 'Female', hair: { style: 1, color: 0 } })
  if (made.error !== null) throw new Error(made.error.message)
  const state = structuredClone(made.state)
  const c1 = state.characters.c1!
  state.characters.c1 = { ...c1, statuses: { Blessing: plain }, skills: { ...c1.skills, [PLAGIARISM_ID]: 3 }, copiedSkill: { skillId: BASH, level: 7 } }
  return state
}

function load(save: unknown): GameState {
  const loaded = parseSave(packText(JSON.stringify(save)))
  if ('error' in loaded) throw new Error(`${loaded.error}: ${loaded.detail}`)
  return loaded.state
}

describe('fromVersion3: stage 5 fields (save version 4)', () => {
  it('is the step from version 3, and version 4 is written today', () => {
    expect(CURRENT_SAVE_VERSION).toBe(4)
    expect(migrations[3]).toBe(fromVersion3)
    expect(createNewGame(1).version).toBe(4)
  })

  it('fills the status fields on characters and both sides of a fight, caps the copy, and copies what it changes', () => {
    const old = deepFreeze({
      version: 3,
      characters: { c1: { statuses: { Blessing: plain }, skills: { [PLAGIARISM_ID]: 3 }, copiedSkill: { skillId: BASH, level: 7 } }, c2: { statuses: {}, skills: {}, copiedSkill: { skillId: BASH, level: 1 } } },
      parties: { p1: { encounter: { players: [{ statuses: { Poison: plain } }], monsters: [{ statuses: { Blind: plain } }] } } }
    })
    const next = fromVersion3(old) as any
    expect(next.characters.c1.statuses.Blessing).toEqual(filled)
    expect(next.characters.c1.copiedSkill).toEqual({ skillId: BASH, level: 3 })
    // Without Plagiarism the copy is forgotten (pc.cpp:2406-2414).
    expect(next.characters.c2.copiedSkill).toBeNull()
    expect(next.parties.p1.encounter.players[0].statuses.Poison).toEqual(filled)
    expect(next.parties.p1.encounter.monsters[0].statuses.Blind).toEqual(filled)
    // Run again it changes nothing: the very same object.
    expect(fromVersion3(next)).toBe(next)
  })

  it('loads a version 3 save as version 4, the result passing the shape check', () => {
    const state = load({ ...oldGame(), version: 3 })
    expect(state.version).toBe(4)
    expect(state.characters.c1?.statuses.Blessing).toEqual(filled)
    expect(state.characters.c1?.copiedSkill).toEqual({ skillId: BASH, level: 3 })
    expect(shapeProblem(state)).toBeNull()
  })

  it('loads a version 2 save through both steps to version 4', () => {
    const old: any = { ...oldGame(), version: 2 }
    // Fields version 3 added: the version 2 step puts them back.
    for (const party of Object.values<any>(old.parties)) delete party.useKafra
    for (const character of Object.values<any>(old.characters)) {
      for (const field of ['jobChange', 'rebornFrom', 'petId', 'homunculus', 'mercenary', 'mercenaryOrder', 'mercenaryLoyalty']) delete character[field]
    }
    const state = load(old)
    expect(state.version).toBe(4)
    expect(state.characters.c1?.jobChange).toBeNull()
    expect(state.characters.c1?.statuses.Blessing).toEqual(filled)
    expect(state.characters.c1?.copiedSkill).toEqual({ skillId: BASH, level: 3 })
    expect(shapeProblem(state)).toBeNull()
  })

  it('round trips a version 4 save unchanged', () => {
    const state = load({ ...oldGame(), version: 3 })
    const again = parseSave(serializeSave(state))
    expect(again).toEqual({ state })
  })
})
