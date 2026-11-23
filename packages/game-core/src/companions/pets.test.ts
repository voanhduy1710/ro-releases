import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { applyCommand } from '../engine/commands.ts'
import { openDraft } from '../engine/draft.ts'
import { bonusValue, statBonus } from '../equipment/bonus-set.ts'
import { collectBonuses } from '../equipment/collect.ts'
import type { Rng } from '../rng.ts'
import { tuning } from '../tuning.ts'
import { petIntimacyFor } from './pet-bonus.ts'
import { feedingIntimacy, onOwnerDied, PET_INTIMACY_LOYAL, tameChance, tryTame } from './pets.ts'
import { gameWith, withPet, withStorage } from './test-kit.ts'
import { upkeep } from './upkeep.ts'

const data = loadTestData()
const PORING = 1002
const UNRIPE_APPLE = 619
const APPLE_JUICE = 531
const BACKPACK = 10013
const MINUTE = 60_000

/** A random source whose every chance comes out as `yes`. */
const fixed = (yes: boolean): Rng => ({ next: () => 0, int: (min) => min, chance: () => yes, state: () => 0 })

describe('the Poring row of pets.json (the plan says capture 2,000, fullness 3, fed +50, start 250)', () => {
  it('has the reference values', () => {
    expect(data.pet(PORING)).toMatchObject({
      tameItemId: UNRIPE_APPLE,
      foodItemId: APPLE_JUICE,
      equipItemId: BACKPACK,
      captureRate: 2000,
      fullness: 3,
      hungryDelaySeconds: 60,
      // The plan's "fed +50" is the intimacy per feeding; hunger per feeding is 20.
      intimacyFed: 50,
      hungerIncrease: 20,
      intimacyStart: 250,
      intimacyHungry: -5,
      intimacyOwnerDie: -20
    })
  })
})

describe('tameChance (pet.cpp:1332, pet_legacy_formula: no)', () => {
  it('is the capture rate at full HP and one and a half times it at 50% HP', () => {
    expect(tameChance(2000, 100)).toBe(2000)
    expect(tameChance(2000, 50)).toBe(3000)
    expect(tameChance(2000, 0)).toBe(4000)
  })
  it('works in integers, in the reference order, and is never below 1', () => {
    expect(tameChance(333, 67)).toBe(333 + Math.trunc((33 * 333) / 100))
    expect(tameChance(0, 100)).toBe(1)
  })
})

describe('orderTame, cancelTame, tryTame', () => {
  const base = withStorage(gameWith(data), { [UNRIPE_APPLE]: 1 })

  it('reserves the taming item from the storage and gives it back on cancel', () => {
    const ordered = applyCommand(base, data, { kind: 'orderTame', characterId: 'c1', mobId: PORING })
    expect(ordered.error).toBeNull()
    expect(ordered.state.account.storage.stacks[UNRIPE_APPLE]).toBeUndefined()
    expect(ordered.state.account.tameOrders).toEqual([{ mobId: PORING, characterId: 'c1' }])
    expect(applyCommand(ordered.state, data, { kind: 'orderTame', characterId: 'c1', mobId: PORING }).error).toMatchObject({ rule: 'alreadyOrdered' })
    const cancelled = applyCommand(ordered.state, data, { kind: 'cancelTame', mobId: PORING })
    expect(cancelled.state.account.storage.stacks[UNRIPE_APPLE]).toBe(1)
    expect(cancelled.state.account.tameOrders).toEqual([])
  })

  it('refuses without the item, for a monster that is no pet, and a cancel with no order', () => {
    expect(applyCommand(gameWith(data), data, { kind: 'orderTame', characterId: 'c1', mobId: PORING }).error).toMatchObject({ kind: 'notEnoughInStorage', itemId: UNRIPE_APPLE })
    expect(applyCommand(base, data, { kind: 'orderTame', characterId: 'c1', mobId: 1001 }).error).toMatchObject({ rule: 'notAPet' })
    expect(applyCommand(base, data, { kind: 'cancelTame', mobId: PORING }).error).toMatchObject({ rule: 'noTameOrder' })
  })

  it('on success makes a pet with the start intimacy and hunger 100, out with the tamer; on failure nothing', () => {
    const ordered = applyCommand(base, data, { kind: 'orderTame', characterId: 'c1', mobId: PORING }).state
    const won = openDraft(ordered)
    const event = tryTame(won, data, fixed(true), { mobId: PORING, characterId: 'c1' }, 100)
    expect(event).toMatchObject({ kind: 'tameTried', mobId: PORING, success: true, petId: 'pet1' })
    expect(won.state.account.pets?.pet1).toMatchObject({ mobId: PORING, name: 'Poring', intimacy: 250, hunger: 100, accessory: false, nextHungerAtMs: MINUTE })
    expect(won.state.characters.c1?.petId).toBe('pet1')
    expect(won.state.account.tameOrders).toEqual([])

    const lost = openDraft(ordered)
    expect(tryTame(lost, data, fixed(false), { mobId: PORING, characterId: 'c1' }, 100)).toMatchObject({ success: false, petId: null })
    expect(lost.state.account.pets).toEqual({})
    expect(lost.state.account.tameOrders).toEqual([])
  })
})

describe('Poring hunger and feeding (pet.cpp:852-884, 1652-1674)', () => {
  const start = withPet(withStorage(gameWith(data), { [APPLE_JUICE]: 100 }), 'c1', { id: 'pet1', mobId: PORING })
  const at = (ticks: number) => upkeep(start, data, 0, ticks * MINUTE)
  const pet = (ticks: number) => at(ticks).state.account.pets?.pet1

  it('feeds for the first time after 25 ticks: hunger 100 - 25 x 3 = 25, then +20', () => {
    expect(pet(24)).toMatchObject({ hunger: 28, intimacy: 250 })
    expect(pet(25)).toMatchObject({ hunger: 45, intimacy: 300 })
    expect(at(25).state.account.storage.stacks[APPLE_JUICE]).toBe(99)
  })

  it('then feeds every 7, 7, 6 ticks (hunger 45 → 24, 44 → 23, 43 → 25), not every 7: the food gives 20 hunger, not 50', () => {
    const feedTicks: number[] = []
    let last = 300
    for (let tick = 26; tick <= 70; tick++) {
      const intimacy = pet(tick)?.intimacy ?? 0
      if (intimacy !== last) feedTicks.push(tick)
      last = intimacy
    }
    expect(feedTicks).toEqual([32, 39, 45, 52, 59, 65])
  })

  it('reaches loyal after 14 feedings (250 + 14 x 50 = 950), and then gives LUK +2 and critical +1', () => {
    const before = at(111)
    expect(before.state.account.pets?.pet1?.intimacy).toBe(900)
    const loyal = at(112)
    expect(loyal.state.account.pets?.pet1?.intimacy).toBe(950)
    expect(loyal.events.filter((e) => e.kind === 'petLoyal')).toEqual([{ kind: 'petLoyal', atMs: 112 * MINUTE, petId: 'pet1' }])
    const character = loyal.state.characters.c1
    if (character === undefined) throw new Error('no c1')
    expect(petIntimacyFor(character, loyal.state, data)).toBe(950)
    const bonuses = collectBonuses(character, loyal.state, data)
    expect(statBonus(bonuses, 'luk')).toBe(2)
    expect(bonusValue(bonuses, 'crit')).toBe(1)
    const notYet = collectBonuses(character, before.state, data)
    expect(statBonus(notYet, 'luk')).toBe(0)
    expect(bonusValue(notYet, 'crit')).toBe(0)
  })

  it('without food stops quietly once, starves from hunger 0 every 20 s and stops at intimacy 1', () => {
    const hungry = withPet(gameWith(data), 'c1', { id: 'pet1', mobId: PORING })
    const day = upkeep(hungry, data, 0, 24 * 60 * MINUTE)
    expect(day.state.account.pets?.pet1).toMatchObject({ hunger: 0, intimacy: 1, upkeepStopped: 'noFood' })
    expect(day.events).toEqual([{ kind: 'upkeepStopped', atMs: 25 * MINUTE, characterId: 'c1', companion: 'pet', reason: 'noFood' }])
    // Hunger 1 after 33 ticks; the 34th goes below 0: −5 intimacy, then every 20 s (pet.cpp:864-876).
    const first = upkeep(hungry, data, 0, 34 * MINUTE).state.account.pets?.pet1
    expect(first).toMatchObject({ hunger: 0, intimacy: 245, nextHungerAtMs: 34 * MINUTE + 20_000 })
    expect(upkeep(hungry, data, 0, 34 * MINUTE + 40_000).state.account.pets?.pet1?.intimacy).toBe(235)
  })

  it('takes the food the owner carries before the storage', () => {
    const carrying = { ...start, characters: { ...start.characters, c1: { ...(start.characters.c1 as NonNullable<typeof start.characters.c1>), carried: { [APPLE_JUICE]: 1 } } } }
    const fed = upkeep(carrying, data, 0, 25 * MINUTE).state
    expect(fed.characters.c1?.carried[APPLE_JUICE]).toBeUndefined()
    expect(fed.account.storage.stacks[APPLE_JUICE]).toBe(100)
  })

  it('gives the full intimacy for any feeding at 75 or less, half above, the overfeeding penalty above 90 (pet.cpp:1652-1668)', () => {
    const row = data.pet(PORING)
    if (row === undefined) throw new Error('no Poring')
    expect(feedingIntimacy(row, 25)).toBe(50)
    expect(feedingIntimacy(row, 75)).toBe(50)
    expect(feedingIntimacy(row, 76)).toBe(25)
    expect(feedingIntimacy(row, 91)).toBe(-100)
  })
})

describe('pet bonuses and the accessory', () => {
  const loyal = withPet(gameWith(data), 'c1', { id: 'pet1', mobId: PORING, intimacy: PET_INTIMACY_LOYAL })
  const c1 = loyal.characters.c1
  if (c1 === undefined) throw new Error('no c1')

  it('the petIntimacy operand is 0 with no pet out', () => {
    const none = gameWith(data)
    const character = none.characters.c1
    if (character === undefined) throw new Error('no c1')
    expect(petIntimacyFor(character, none, data)).toBe(0)
    expect(statBonus(collectBonuses(character, none, data), 'luk')).toBe(0)
  })

  it('follows the reference by default: the script needs no accessory (status.cpp:4205-4210)', () => {
    expect(tuning.petBonusNeedsAccessory).toBe(false)
    expect(statBonus(collectBonuses(c1, loyal, data), 'luk')).toBe(2)
  })

  it('with tuning.petBonusNeedsAccessory the bonus waits for the accessory, which equipPetAccessory puts on from the storage', () => {
    const tunable = tuning as { petBonusNeedsAccessory: boolean }
    tunable.petBonusNeedsAccessory = true
    try {
      expect(petIntimacyFor(c1, loyal, data)).toBe(0)
      expect(statBonus(collectBonuses(c1, loyal, data), 'luk')).toBe(0)
      expect(applyCommand(loyal, data, { kind: 'equipPetAccessory', petId: 'pet1' }).error).toMatchObject({ kind: 'notEnoughInStorage', itemId: BACKPACK })
      const worn = applyCommand(withStorage(loyal, { [BACKPACK]: 1 }), data, { kind: 'equipPetAccessory', petId: 'pet1' })
      expect(worn.error).toBeNull()
      expect(worn.state.account.storage.stacks[BACKPACK]).toBeUndefined()
      expect(worn.state.account.pets?.pet1?.accessory).toBe(true)
      expect(statBonus(collectBonuses(c1, worn.state, data), 'luk')).toBe(2)
      expect(applyCommand(worn.state, data, { kind: 'equipPetAccessory', petId: 'pet1' }).error).toMatchObject({ rule: 'alreadyWorn' })
    } finally {
      tunable.petBonusNeedsAccessory = false
    }
  })
})

describe('assignPet', () => {
  const two = withPet(gameWith(data, 2), 'c1', { id: 'pet1', mobId: PORING, nextHungerAtMs: 5_000 })

  it('moves a pet from one character to another, keeping its hunger clock', () => {
    const moved = applyCommand(two, data, { kind: 'assignPet', characterId: 'c2', petId: 'pet1' })
    expect(moved.error).toBeNull()
    expect(moved.state.characters.c1?.petId).toBeNull()
    expect(moved.state.characters.c2?.petId).toBe('pet1')
    expect(moved.state.account.pets?.pet1?.nextHungerAtMs).toBe(5_000)
  })

  it('puts a pet back into its egg (its hunger stops) and takes it out again with a fresh tick', () => {
    const back = applyCommand(two, data, { kind: 'assignPet', characterId: 'c1', petId: null }).state
    expect(back.characters.c1?.petId).toBeNull()
    expect(back.account.pets?.pet1?.nextHungerAtMs).toBeNull()
    expect(upkeep(back, data, 0, 600 * MINUTE).state.account.pets?.pet1?.hunger).toBe(100)
    const out = applyCommand({ ...back, clockMs: 1_000 }, data, { kind: 'assignPet', characterId: 'c1', petId: 'pet1' }).state
    expect(out.account.pets?.pet1?.nextHungerAtMs).toBe(1_000 + MINUTE)
  })

  it('refuses a pet the account does not have', () => {
    expect(applyCommand(two, data, { kind: 'assignPet', characterId: 'c1', petId: 'pet9' }).error).toMatchObject({ rule: 'unknownPet' })
  })
})

describe('onOwnerDied (pc.cpp:9839-9843)', () => {
  it('takes intimacyOwnerDie (−20) from the pet out, never below 1', () => {
    const state = withPet(gameWith(data), 'c1', { id: 'pet1', mobId: PORING, intimacy: 250 })
    const draft = openDraft(state)
    onOwnerDied(draft, data, 'c1')
    expect(draft.state.account.pets?.pet1?.intimacy).toBe(230)
    const low = openDraft(withPet(gameWith(data), 'c1', { id: 'pet1', mobId: PORING, intimacy: 5 }))
    onOwnerDied(low, data, 'c1')
    expect(low.state.account.pets?.pet1?.intimacy).toBe(1)
  })
})
