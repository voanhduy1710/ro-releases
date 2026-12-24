import { describe, expect, it } from 'vitest'
import { homunculusRow, newHomunculus } from '../companions/homunculus.ts'
import { gameWith, withCharacter, withPet } from '../companions/test-kit.ts'
import { loadTestData } from '../data/test-data.ts'
import { applyCommand } from '../engine/commands.ts'
import type { GameState } from '../state/types.ts'
import { fromVersion2 } from './migrate-v2.ts'
import { CURRENT_SAVE_VERSION } from './migrate.ts'
import { packText } from './pack.ts'
import { parseSave, serializeSave } from './serialize.ts'
import { shapeProblem } from './validate.ts'

const data = loadTestData()

function load(save: unknown): GameState {
  const loaded = parseSave(packText(JSON.stringify(save)))
  if ('error' in loaded) throw new Error(`${loaded.error}: ${loaded.detail}`)
  return loaded.state
}

/** Two characters; c1 has a pet out, a Lif and a mercenary on autoRenew. */
function withCompanions(): GameState {
  const lif = homunculusRow(data, 'Lif')
  if (lif === undefined) throw new Error('no Lif')
  let state = withCharacter(gameWith(data, 2), 'c1', { baseLevel: 40, homunculus: newHomunculus(lif, 0) })
  state = withPet(state, 'c1', { id: 'pet1', mobId: 1002 })
  state = { ...state, account: { ...state.account, zeny: 50_000, tameOrders: [{ mobId: 1063, characterId: 'c2' }] } }
  const hired = applyCommand(state, data, { kind: 'hireMercenary', characterId: 'c1', type: 'Lancer', grade: 3, autoRenew: true })
  if (hired.error !== null) throw new Error(hired.error.message)
  return hired.state
}

describe('fromVersion2: companion fields (stage 6 Tasks 4b, 5, 6)', () => {
  it('gives the account pets and tameOrders and every character null companions and zero loyalty, keeping what is there', () => {
    const old = {
      version: 2,
      parties: {},
      account: { zeny: 1, pets: { pet1: { id: 'pet1' } } },
      characters: { c1: { id: 'c1' }, c2: { id: 'c2', petId: 'pet1', mercenaryLoyalty: { Archer: 3, Lancer: 0, Swordman: 0 } }, c3: 7 }
    }
    const copy = structuredClone(old)
    const migrated = fromVersion2(old) as { account: unknown; characters: unknown }
    expect(migrated.account).toEqual({ zeny: 1, pets: { pet1: { id: 'pet1' } }, tameOrders: [] })
    // The same step also adds the job change fields (stage 5, save/migrate-v2-job-change.test.ts).
    const none = {
      jobChange: null,
      rebornFrom: null,
      copiedSkill: null,
      petId: null,
      homunculus: null,
      mercenary: null,
      mercenaryOrder: null,
      mercenaryLoyalty: { Archer: 0, Lancer: 0, Swordman: 0 }
    }
    expect(migrated.characters).toEqual({
      c1: { id: 'c1', ...none },
      c2: { ...none, id: 'c2', petId: 'pet1', mercenaryLoyalty: { Archer: 3, Lancer: 0, Swordman: 0 } },
      c3: 7
    })
    expect(old).toEqual(copy)
  })

  it('loads a version 2 save with the fields filled, and the result passes the shape check', () => {
    const old: any = structuredClone(gameWith(data, 2))
    old.version = 2
    delete old.account.pets
    delete old.account.tameOrders
    const state = load(old)
    expect(state.version).toBe(CURRENT_SAVE_VERSION)
    expect(state.account.pets).toEqual({})
    expect(state.account.tameOrders).toEqual([])
    for (const character of Object.values(state.characters)) {
      expect(character).toMatchObject({ petId: null, homunculus: null, mercenary: null, mercenaryOrder: null, mercenaryLoyalty: { Archer: 0, Lancer: 0, Swordman: 0 } })
    }
    expect(shapeProblem(state)).toBeNull()
  })

  it('a version 3 save written before the fields existed loads, the fields reading as left out', () => {
    const old: any = structuredClone(gameWith(data, 1))
    delete old.account.pets
    delete old.account.tameOrders
    const state = load(old)
    expect(state.account.pets ?? {}).toEqual({})
    expect(state.characters.c1?.petId ?? null).toBeNull()
  })

  it('a save with companions goes through serializeSave and parseSave unchanged', () => {
    const state = withCompanions()
    expect(shapeProblem(state)).toBeNull()
    const loaded = parseSave(serializeSave(state))
    expect('state' in loaded && loaded.state).toEqual(state)
  })

  it('the shape check refuses damaged companion fields', () => {
    const broken = (change: (save: any) => void): string | null => {
      const copy: any = structuredClone(withCompanions())
      change(copy)
      return shapeProblem(copy)
    }
    expect(broken(() => {})).toBeNull()
    expect(broken((s) => (s.account.pets = []))).toBe('account.pets: expected an object, found a list')
    expect(broken((s) => (s.account.pets.pet1.intimacy = 10.5))).toBe('account.pets.pet1.intimacy: expected a whole number from 0 to 1000, found number 10.5')
    expect(broken((s) => (s.account.pets.pet1.hunger = 101))).toBe('account.pets.pet1.hunger: expected a whole number from 0 to 100, found number 101')
    expect(broken((s) => (s.account.pets.pet1.id = 'pet2'))).toBe('account.pets.pet1.id: expected "pet1", the key it is stored under, found string "pet2"')
    expect(broken((s) => (s.account.pets.pet1.upkeepStopped = 'tired'))).toMatch(/^account\.pets\.pet1\.upkeepStopped: expected null or one of/)
    expect(broken((s) => s.account.tameOrders.push({ mobId: 1063, characterId: 'c1' }))).toBe(
      'account.tameOrders[1].mobId: expected one order per monster, found number 1063 twice'
    )
    expect(broken((s) => (s.characters.c2.petId = 'pet1'))).toBe('characters.c2.petId: pet1 is already out with c1')
    expect(broken((s) => (s.characters.c2.petId = 'pet9'))).toBe('characters.c2.petId: expected a pet of account.pets, found string "pet9"')
    expect(broken((s) => (s.characters.c1.homunculus.stats.str = -1))).toBe('characters.c1.homunculus.stats.str: expected a whole number from 0 to 1000000, found number -1')
    expect(broken((s) => (s.characters.c1.homunculus.nextHungerAtMs = 1.5))).toBe(
      'characters.c1.homunculus.nextHungerAtMs: expected a whole number of 0 or more, found number 1.5'
    )
    expect(broken((s) => (s.characters.c1.mercenary.contractEndsAtMs = -1))).toBe(
      'characters.c1.mercenary.contractEndsAtMs: expected a whole number of 0 or more, found number -1'
    )
    expect(broken((s) => (s.characters.c1.mercenaryOrder.grade = 11))).toBe('characters.c1.mercenaryOrder.grade: expected a whole number from 1 to 10, found number 11')
    expect(broken((s) => (s.characters.c1.mercenaryOrder.type = 'Mage'))).toBe('characters.c1.mercenaryOrder.type: expected one of Archer, Lancer, Swordman, found string "Mage"')
    expect(broken((s) => (s.characters.c1.mercenaryLoyalty.Gunner = 1))).toBe('characters.c1.mercenaryLoyalty.Gunner: expected only Archer, Lancer, Swordman')
    expect(broken((s) => (s.characters.c1.mercenaryLoyalty.Lancer = 40_000))).toBe(
      'characters.c1.mercenaryLoyalty.Lancer: expected a whole number from 0 to 32767, found number 40000'
    )
  })
})
