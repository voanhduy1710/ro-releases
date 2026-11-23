import { describe, expect, it } from 'vitest'
import { withPet, withStorage } from '../companions/test-kit.ts'
import { loadTestData } from '../data/test-data.ts'
import type { GameState } from '../state/types.ts'
import { tuning } from '../tuning.ts'
import { advance } from './advance.ts'
import { applyCommand } from './commands.ts'
import { playerFighter } from './fighter.ts'
import { addCharacter, characterIn, debugGame, farmAt, KNIGHT } from './test-kit.ts'

const data = loadTestData()
const PORING = 1002
/** Backpack, the Poring's accessory (pets.json `equipItemId`). */
const BACKPACK = 10013

/** The fighter worked out from the remembered answer (warm) and from a copy no cache has seen (cold). */
function warmAndCold(state: GameState): { warm: unknown; cold: unknown } {
  const warm = playerFighter(characterIn(state, 'c1'), state, data)
  const copy = structuredClone(state)
  return { warm, cold: playerFighter(characterIn(copy, 'c1'), copy, data) }
}

function withIntimacy(state: GameState, intimacy: number): GameState {
  const pet = state.account.pets?.pet1
  if (pet === undefined) throw new Error('no pet1')
  return { ...state, account: { ...state.account, pets: { ...state.account.pets, pet1: { ...pet, intimacy } } } }
}

describe('playerFighter does not depend on what it remembered (contract A2.1)', () => {
  const knight = addCharacter(debugGame(3), data, KNIGHT).state

  it('gives the same fighter warm and from a structuredClone, with no pet and with a loyal pet', () => {
    const none = warmAndCold(knight)
    expect(none.warm).toEqual(none.cold)
    // The pet comes out after the fighter without it was remembered.
    const loyal = withPet(knight, 'c1', { id: 'pet1', mobId: PORING, intimacy: 950 })
    const both = warmAndCold(loyal)
    expect(both.warm).toEqual(both.cold)
    expect(both.warm).not.toEqual(none.warm)
  })

  it('follows assignPet and intimacy crossing 910 both ways', () => {
    const egg = withPet(knight, 'c1', { id: 'pet1', mobId: PORING, intimacy: 950 })
    const resting = applyCommand(egg, data, { kind: 'assignPet', characterId: 'c1', petId: null }).state
    const a = warmAndCold(resting)
    expect(a.warm).toEqual(a.cold)
    const out = applyCommand(resting, data, { kind: 'assignPet', characterId: 'c1', petId: 'pet1' }).state
    const b = warmAndCold(out)
    expect(b.warm).toEqual(b.cold)
    expect(b.warm).not.toEqual(a.warm)
    const down = warmAndCold(withIntimacy(out, 909))
    expect(down.warm).toEqual(down.cold)
    expect(down.warm).toEqual(a.warm)
    const up = warmAndCold(withIntimacy(withIntimacy(out, 909), 910))
    expect(up.warm).toEqual(up.cold)
    expect(up.warm).toEqual(b.warm)
  })

  it('follows equipPetAccessory when tuning.petBonusNeedsAccessory is true', () => {
    const tunable = tuning as { petBonusNeedsAccessory: boolean }
    tunable.petBonusNeedsAccessory = true
    try {
      const loyal = withStorage(withPet(knight, 'c1', { id: 'pet1', mobId: PORING, intimacy: 950 }), { [BACKPACK]: 1 })
      const bare = warmAndCold(loyal)
      expect(bare.warm).toEqual(bare.cold)
      const worn = applyCommand(loyal, data, { kind: 'equipPetAccessory', petId: 'pet1' })
      expect(worn.error).toBeNull()
      const dressed = warmAndCold(worn.state)
      expect(dressed.warm).toEqual(dressed.cold)
      expect(dressed.warm).not.toEqual(bare.warm)
    } finally {
      tunable.petBonusNeedsAccessory = false
    }
  })

  it('one hour of farming gives the same result from a state and from its structuredClone', () => {
    // Warm the cache with the pet-less fighter first, as a running game would have.
    playerFighter(characterIn(knight, 'c1'), knight, data)
    const start = farmAt(withPet(knight, 'c1', { id: 'pet1', mobId: PORING, intimacy: 950 }), data, 'prt_fild08')
    const warm = advance(start, data, 3_600_000)
    const cold = advance(structuredClone(start), data, 3_600_000)
    expect(warm.state).toEqual(cold.state)
    expect(warm.events).toEqual(cold.events)
    expect(warm.events.filter((e) => e.kind === 'encounterStart').length).toBeGreaterThan(10)
  })
})
