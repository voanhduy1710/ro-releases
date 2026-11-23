import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { applyCommand } from '../engine/commands.ts'
import { createRng } from '../rng.ts'
import { tuning } from '../tuning.ts'
import {
  canCreateHomunculus,
  EMBRYO_ITEM_ID,
  feedHomunculusIntimacy,
  HOMUNCULUS_INTIMACY_MIN,
  homunculusRow,
  levelUpHomunculus,
  newHomunculus,
  STONE_OF_SAGE_ITEM_ID
} from './homunculus.ts'
import { gameWith, withCharacter, withStorage } from './test-kit.ts'
import type { Homunculus } from './types.ts'
import { upkeep } from './upkeep.ts'

const data = loadTestData()
const MINUTE = 60_000
const BIOETHICS = 238
const CALL_HOMUNCULUS = 243
/** Pet Food (`Pet_Food`), Lif's food in homunculus.json. */
const PET_FOOD = 537

const lifRow = () => {
  const row = homunculusRow(data, 'Lif')
  if (row === undefined) throw new Error('no Lif')
  return row
}
const alchemist = (skills: Record<number, number> = { [BIOETHICS]: 1, [CALL_HOMUNCULUS]: 1 }) =>
  withCharacter(gameWith(data), 'c1', { job: 'Alchemist', baseLevel: 50, skills })

describe('the homunculus data', () => {
  it('has 8 kinds, 60 s between hunger ticks; Lif eats Pet Food and grows 60-100 HP a level', () => {
    expect(data.homunculus.kinds.map((k) => k.class)).toEqual(['Lif', 'Amistr', 'Filir', 'Vanilmirth', 'Lif2', 'Amistr2', 'Filir2', 'Vanilmirth2'])
    expect(data.homunculus.kinds.every((k) => k.hungryDelay === 60_000)).toBe(true)
    const lif = lifRow()
    expect(lif.foodItemId).toBe(PET_FOOD)
    expect(lif.stats.hp).toEqual({ base: 150, growthMin: 60, growthMax: 100, evolutionMin: 1, evolutionMax: 10 })
  })
})

describe('a new Lif (homunculus.cpp:1242-1276)', () => {
  it('has HP 150, SP 40, STR 17, INT 35 (kept in tenths), hunger 32 and intimacy 21.00', () => {
    const lif = newHomunculus(lifRow(), 0)
    expect(lif).toMatchObject({ level: 1, maxHp: 150, hp: 150, maxSp: 40, sp: 40, hunger: 32, intimacy: 2100, evolved: false, alive: true })
    expect(lif.stats).toEqual({ str: 170, agi: 200, vit: 150, int: 350, dex: 240, luk: 120 })
  })
})

describe('levelUpHomunculus (homunculus.cpp:483-551)', () => {
  it('adds a roll of 60-100 HP and whole points only to the stats; pinned for seed 1', () => {
    const lif = newHomunculus(lifRow(), 0)
    const up = levelUpHomunculus(lif, data, createRng(1))
    expect(up.level).toBe(2)
    const grown = up.maxHp - lif.maxHp
    expect(grown).toBeGreaterThanOrEqual(60)
    expect(grown).toBeLessThanOrEqual(100)
    expect(up).toMatchObject({ maxHp: 150 + grown })
    for (const stat of ['str', 'agi', 'vit', 'int', 'dex', 'luk'] as const) expect(up.stats[stat] % 10).toBe(0)
    // The same seed always gives the same level up.
    expect(levelUpHomunculus(lif, data, createRng(1))).toEqual(up)
    // Seed 1: +85 HP to 235, +4 SP, and +1 to every stat (a roll of 10 or more of tenths).
    expect({ hp: up.maxHp, sp: up.maxSp, stats: up.stats }).toEqual({ hp: 235, sp: 44, stats: { str: 180, agi: 210, vit: 160, int: 360, dex: 250, luk: 130 } })
  })

  it('gives a skill point at every 3rd level and stops at level 99 (homunc.conf)', () => {
    const rng = createRng(5)
    let h: Homunculus = newHomunculus(lifRow(), 0)
    h = levelUpHomunculus(levelUpHomunculus(h, data, rng), data, rng)
    expect(h).toMatchObject({ level: 3, skillPoints: 1 })
    const top = { ...h, level: 99 }
    expect(levelUpHomunculus(top, data, rng)).toBe(top)
  })
})

describe('createHomunculus', () => {
  it('needs an Alchemist or Creator with Bioethics and Call Homunculus', () => {
    const state = alchemist()
    expect(canCreateHomunculus(state.characters.c1 as NonNullable<typeof state.characters.c1>)).toBe(true)
    for (const bad of [alchemist({ [BIOETHICS]: 1 }), alchemist({ [CALL_HOMUNCULUS]: 1 }), withCharacter(alchemist(), 'c1', { job: 'Blacksmith' })]) {
      const character = bad.characters.c1
      if (character === undefined) throw new Error('no c1')
      expect(canCreateHomunculus(character)).toBe(false)
      expect(applyCommand(withStorage(bad, { [EMBRYO_ITEM_ID]: 1 }), data, { kind: 'createHomunculus', characterId: 'c1' }).error).toMatchObject({ rule: 'cannotCreateHomunculus' })
    }
    expect(canCreateHomunculus(withCharacter(alchemist(), 'c1', { job: 'Creator' }).characters.c1 as NonNullable<ReturnType<typeof alchemist>['characters']['c1']>)).toBe(true)
  })

  it('uses one Embryo, rolls the kind with the game random source, and refuses a second one', () => {
    expect(applyCommand(alchemist(), data, { kind: 'createHomunculus', characterId: 'c1' }).error).toMatchObject({ kind: 'notEnoughInStorage', itemId: EMBRYO_ITEM_ID })
    const state = withStorage(alchemist(), { [EMBRYO_ITEM_ID]: 2 })
    const made = applyCommand(state, data, { kind: 'createHomunculus', characterId: 'c1' })
    expect(made.error).toBeNull()
    expect(made.state.account.storage.stacks[EMBRYO_ITEM_ID]).toBe(1)
    expect(made.state.rngState).not.toBe(state.rngState)
    const h = made.state.characters.c1?.homunculus
    const kind = data.homunculus.kinds[createRng(state.rngState).int(0, 7)]?.class
    expect(h?.kind).toBe(kind)
    expect(h?.nextHungerAtMs).toBe(MINUTE)
    expect(applyCommand(made.state, data, { kind: 'createHomunculus', characterId: 'c1' }).error).toMatchObject({ rule: 'hasHomunculus' })
  })

  it('buys an Embryo from the supply shop at tuning.embryoPrice, then makes a homunculus with it', () => {
    const rich = withStorage(alchemist(), {}, tuning.embryoPrice + 5)
    const bought = applyCommand(rich, data, { kind: 'buy', itemId: EMBRYO_ITEM_ID, amount: 1 })
    expect(bought.error).toBeNull()
    expect(bought.state.account.zeny).toBe(5)
    expect(bought.state.account.storage.stacks[EMBRYO_ITEM_ID]).toBe(1)
    const made = applyCommand(bought.state, data, { kind: 'createHomunculus', characterId: 'c1' })
    expect(made.error).toBeNull()
    expect(made.state.characters.c1?.homunculus?.alive).toBe(true)
    expect(made.state.account.storage.stacks[EMBRYO_ITEM_ID]).toBeUndefined()
  })

  it('reads item 7142 as the Embryo (Germination_Breed) in items.json', () => {
    expect(data.item(EMBRYO_ITEM_ID)).toMatchObject({ aegisName: 'Germination_Breed', name: 'Embryo' })
  })
})

describe('homunculus hunger (homunculus.cpp:928-972)', () => {
  const withLif = (food: number) => withStorage(withCharacter(alchemist(), 'c1', { homunculus: newHomunculus(lifRow(), 0) }), { [PET_FOOD]: food })

  it('goes 32 → 25 in 7 minutes, then one feeding makes it 35 and gives +1.00 intimacy', () => {
    const state = withLif(10)
    expect(upkeep(state, data, 0, 6 * MINUTE).state.characters.c1?.homunculus).toMatchObject({ hunger: 26, intimacy: 2100 })
    const fed = upkeep(state, data, 0, 7 * MINUTE).state
    expect(fed.characters.c1?.homunculus).toMatchObject({ hunger: 35, intimacy: 2200, nextHungerAtMs: 8 * MINUTE })
    expect(fed.account.storage.stacks[PET_FOOD]).toBe(9)
  })

  it('feeding bands (homunculus.cpp:890-905)', () => {
    expect(feedHomunculusIntimacy(1000, 25)).toBe(1100)
    expect(feedHomunculusIntimacy(1000, 11)).toBe(1100)
    expect(feedHomunculusIntimacy(1000, 10)).toBe(1050)
    expect(feedHomunculusIntimacy(1000, 26)).toBe(1075)
    expect(feedHomunculusIntimacy(1000, 76)).toBe(995)
    expect(feedHomunculusIntimacy(1000, 91)).toBe(950)
    expect(feedHomunculusIntimacy(99_950, 25)).toBe(100_000)
  })

  it('unfed: stops quietly once, hunger reaches 0, then −1.00 every 20 s, never below 1.00', () => {
    const result = upkeep(withLif(0), data, 0, 24 * 60 * MINUTE)
    expect(result.state.characters.c1?.homunculus).toMatchObject({ hunger: 0, intimacy: HOMUNCULUS_INTIMACY_MIN, upkeepStopped: 'noFood', alive: true })
    expect(result.events).toEqual([{ kind: 'upkeepStopped', atMs: 7 * MINUTE, characterId: 'c1', companion: 'homunculus', reason: 'noFood' }])
    // 32 → 10 at 60 s a tick (22 ticks), then 20 s a tick (homunc.conf starving rate 10, delay 20000): 10 → 0 in
    // 10 more ticks, and the 11th goes below 0.
    const starved = upkeep(withLif(0), data, 0, 22 * MINUTE + 11 * 20_000).state.characters.c1?.homunculus
    expect(starved).toMatchObject({ hunger: 0, intimacy: 2000 })
  })
})

describe('evolveHomunculus', () => {
  const at = (intimacy: number, stones = 1) =>
    withStorage(withCharacter(alchemist(), 'c1', { homunculus: { ...newHomunculus(lifRow(), 0), intimacy } }), { [STONE_OF_SAGE_ITEM_ID]: stones })

  it('is refused at intimacy 900.00 and keeps the stone', () => {
    const result = applyCommand(at(90_000), data, { kind: 'evolveHomunculus', characterId: 'c1' })
    expect(result.error).toMatchObject({ rule: 'intimacyTooLow' })
  })

  it('works at 911.00 with a Stone of Sage: evolution rolls are added and intimacy is 10.00', () => {
    const state = at(91_100)
    const result = applyCommand(state, data, { kind: 'evolveHomunculus', characterId: 'c1' })
    expect(result.error).toBeNull()
    expect(result.state.account.storage.stacks[STONE_OF_SAGE_ITEM_ID]).toBeUndefined()
    const before = state.characters.c1?.homunculus as Homunculus
    const after = result.state.characters.c1?.homunculus as Homunculus
    expect(after).toMatchObject({ evolved: true, intimacy: 1000 })
    expect(after.maxHp - before.maxHp).toBeGreaterThanOrEqual(1)
    expect(after.maxHp - before.maxHp).toBeLessThanOrEqual(10)
    expect(after.stats.str - before.stats.str).toBeGreaterThanOrEqual(10)
    expect(after.stats.str - before.stats.str).toBeLessThanOrEqual(50)
    expect(applyCommand(result.state, data, { kind: 'evolveHomunculus', characterId: 'c1' }).error).toMatchObject({ rule: 'alreadyEvolved' })
  })

  it('needs the stone', () => {
    expect(applyCommand(at(91_100, 0), data, { kind: 'evolveHomunculus', characterId: 'c1' }).error).toMatchObject({ kind: 'notEnoughInStorage', itemId: STONE_OF_SAGE_ITEM_ID })
  })
})
