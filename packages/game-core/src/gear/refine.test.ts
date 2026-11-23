import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { advance } from '../engine/advance.ts'
import type { Command, CommandResult } from '../engine/command-types.ts'
import { applyCommand } from '../engine/commands.ts'
import { playerFighter } from '../engine/fighter.ts'
import { addCharacter, characterIn, debugGame, farmAt, KNIGHT, pieceOf, play } from '../engine/test-kit.ts'
import { deepFreeze, itemId } from '../fight/test-kit.ts'
import { createRng } from '../rng.ts'
import type { EquipmentPiece, GameState } from '../state/types.ts'
import { tuning } from '../tuning.ts'
import { refineInfo, refineQuote, weaponRefinePercent } from './refine.ts'

const data = loadTestData()
const ORIDECON = 984
const ELUNIUM = 985
const PHRACON = 1010
const ROUGH_ORIDECON = 756

const piece = (aegisName: string, refine: number, cards: number[] = []): EquipmentPiece => ({ id: 'x', itemId: itemId(data, aegisName), refine, cards })

type Setup = { zeny?: number; stacks?: Record<number, number>; give?: { name: string; refine?: number; cards?: string[] } }

/** A debug game with zeny, plain items and one fresh piece in the storage. */
function stocked(setup: Setup, base: GameState = debugGame()): { state: GameState; pieceId: string } {
  let state = base
  if ((setup.zeny ?? 0) > 0) state = play(state, data, { kind: 'debugGiveZeny', amount: setup.zeny ?? 0 })
  for (const [id, amount] of Object.entries(setup.stacks ?? {})) state = play(state, data, { kind: 'debugGiveItem', itemId: Number(id), amount })
  let pieceId = ''
  if (setup.give !== undefined) {
    const { name, refine, cards } = setup.give
    state = play(state, data, { kind: 'debugGiveItem', itemId: itemId(data, name), refine: refine ?? 0, cards: (cards ?? []).map((c) => itemId(data, c)) })
    pieceId = pieceOf(state, data, name).id
  }
  return { state, pieceId }
}

const refineCmd = (pieceId: string, times = 1, stopAtSafeLimit = false): Command => ({ kind: 'refine', pieceId, times, stopAtSafeLimit })

/** The first seed whose first roll fails a chance of `rate` out of 10,000 (the refine command's first roll). */
function failingSeed(rate: number): number {
  for (let seed = 1; ; seed++) if (!createRng(seed).chance(rate)) return seed
}

function run(state: GameState, command: Command): CommandResult {
  const result = applyCommand(deepFreeze(state), data, command)
  if (result.error !== null) throw new Error(`${command.kind} refused: ${result.error.kind}`)
  return result
}

function withFailure<T>(mode: typeof tuning.refineFailure, body: () => T): T {
  const tunable = tuning as { refineFailure: typeof tuning.refineFailure }
  const usual = tunable.refineFailure
  tunable.refineFailure = mode
  try {
    return body()
  } finally {
    tunable.refineFailure = usual
  }
}

describe('refineInfo', () => {
  it('gives the chance, fee and ore of the next step from refine.json', () => {
    expect(refineInfo(piece('Cotton_Shirt', 4), data)).toEqual({
      group: 'Armor', weaponLevel: null, nextLevel: 5, ratePer10000: 6000, zeny: 2000, oreItemId: ELUNIUM, safe: false
    })
    expect(refineInfo(piece('Knife', 7), data)).toEqual({
      group: 'Weapon', weaponLevel: 1, nextLevel: 8, ratePer10000: 6000, zeny: 50, oreItemId: PHRACON, safe: false
    })
    expect(refineInfo(piece('Claymore', 5), data)).toMatchObject({ weaponLevel: 3, ratePer10000: 6000, zeny: 5000, oreItemId: ORIDECON, safe: false })
    expect(refineInfo(piece('Cotton_Shirt', 0), data)).toMatchObject({ nextLevel: 1, ratePer10000: 10_000, safe: true })
  })

  it('is null at +10 and for what cannot be refined', () => {
    expect(refineInfo(piece('Cotton_Shirt', 10), data)).toBeNull()
    expect(refineInfo(piece('Holy_Guard', 0), data)).toBeNull()
    expect(refineInfo(piece('Poring_Card', 0), data)).toBeNull()
  })
})

describe('refine', () => {
  it('succeeds 6,000 ± 150 times in 10,000 seeded tries of armour +4 to +5', () => {
    const { state, pieceId } = stocked({ zeny: 2000, stacks: { [ELUNIUM]: 1 }, give: { name: 'Cotton_Shirt', refine: 4 } })
    let rngState = state.rngState
    let wins = 0
    for (let i = 0; i < 10_000; i++) {
      const result = applyCommand({ ...state, rngState }, data, refineCmd(pieceId))
      expect(result.state.rngState).not.toBe(rngState)
      rngState = result.state.rngState
      if (result.events?.[0]?.kind === 'refined') wins++
    }
    expect(Math.abs(wins - 6000)).toBeLessThanOrEqual(150)
  })

  it('on failure destroys the piece and its cards, takes it off its wearer and names them in the event', () => {
    let state = play(debugGame(), data, { kind: 'createCharacter', name: 'Smithy', gender: 'Male', hair: { style: 1, color: 1 } })
    const setup = stocked({ zeny: 50, stacks: { [PHRACON]: 1 }, give: { name: 'Knife', refine: 9, cards: ['Hydra_Card', 'Hydra_Card'] } }, state)
    state = play(setup.state, data, { kind: 'equip', characterId: 'c1', pieceId: setup.pieceId })
    expect(characterIn(state, 'c1').equipment.rightHand).toBe(setup.pieceId)

    const result = run({ ...state, rngState: failingSeed(2000) }, refineCmd(setup.pieceId, 5))
    const hydra = itemId(data, 'Hydra_Card')
    expect(result.events).toEqual([
      { kind: 'refineFailed', atMs: 0, pieceId: setup.pieceId, itemId: itemId(data, 'Knife'), lostCards: [hydra, hydra], result: 'destroyed', level: 9 }
    ])
    expect(result.state.account.storage.pieces[setup.pieceId]).toBeUndefined()
    expect(characterIn(result.state, 'c1').equipment.rightHand).toBeUndefined()
    expect(result.state.account.zeny).toBe(0)
    expect(result.state.account.storage.stacks[PHRACON]).toBeUndefined()
  })

  it('with times 4 and stopAtSafeLimit takes +0 armour to +4 for 8,000 zeny and 4 Elunium, and goes no further', () => {
    const { state, pieceId } = stocked({ zeny: 100_000, stacks: { [ELUNIUM]: 10 }, give: { name: 'Cotton_Shirt' } })
    const four = run(state, refineCmd(pieceId, 4, true))
    expect(four.state.account.storage.pieces[pieceId]?.refine).toBe(4)
    expect(four.state.account.zeny).toBe(100_000 - 8000)
    expect(four.state.account.storage.stacks[ELUNIUM]).toBe(6)
    expect(four.events?.map((e) => (e.kind === 'refined' ? e.level : -1))).toEqual([1, 2, 3, 4])

    const ten = run(state, refineCmd(pieceId, 10, true))
    expect(ten.state.account.storage.pieces[pieceId]?.refine).toBe(4)
    expect(ten.state.account.zeny).toBe(100_000 - 8000)
    // At the safe limit already: nothing to do, nothing spent.
    const again = run(ten.state, refineCmd(pieceId, 3, true))
    expect(again.state).toBe(ten.state)
    expect(again.events).toEqual([])
  })

  it('refuses without ore with noOre and spends nothing', () => {
    const { state, pieceId } = stocked({ zeny: 100_000, give: { name: 'Cotton_Shirt' } })
    const result = applyCommand(deepFreeze(state), data, refineCmd(pieceId))
    expect(result.error).toMatchObject({ kind: 'noOre', oreItemId: ELUNIUM })
    expect(result.state).toBe(state)
    const claymore = stocked({ zeny: 100_000, give: { name: 'Claymore' } })
    expect(applyCommand(claymore.state, data, refineCmd(claymore.pieceId)).error).toMatchObject({ kind: 'noOre', oreItemId: ORIDECON })
  })

  it('buys a Phracon on the spot for 200 zeny when the storage has none', () => {
    const { state, pieceId } = stocked({ zeny: 250, give: { name: 'Knife' } })
    const once = run(state, refineCmd(pieceId, 3))
    expect(once.state.account.storage.pieces[pieceId]?.refine).toBe(1)
    expect(once.state.account.zeny).toBe(0)
    expect(applyCommand(once.state, data, refineCmd(pieceId)).error).toMatchObject({ kind: 'notEnoughZeny', need: 250, have: 0 })
  })

  it('refuses notEnoughZeny, maxRefine, notRefinable, notInStorage and bad numbers', () => {
    const poor = stocked({ zeny: 1999, stacks: { [ELUNIUM]: 1 }, give: { name: 'Cotton_Shirt' } })
    expect(applyCommand(poor.state, data, refineCmd(poor.pieceId)).error).toMatchObject({ kind: 'notEnoughZeny', need: 2000, have: 1999 })
    const max = stocked({ zeny: 100_000, stacks: { [PHRACON]: 1 }, give: { name: 'Knife', refine: 10 } })
    expect(applyCommand(max.state, data, refineCmd(max.pieceId)).error?.kind).toBe('maxRefine')
    const holy = stocked({ zeny: 100_000, stacks: { [ELUNIUM]: 1 }, give: { name: 'Holy_Guard' } })
    expect(applyCommand(holy.state, data, refineCmd(holy.pieceId)).error?.kind).toBe('notRefinable')
    expect(applyCommand(holy.state, data, refineCmd('i99')).error?.kind).toBe('notInStorage')
    expect(applyCommand(poor.state, data, refineCmd(poor.pieceId, 0)).error?.kind).toBe('invalidInput')
    expect(applyCommand(poor.state, data, { ...refineCmd(poor.pieceId), stopAtSafeLimit: 'yes' } as never).error?.kind).toBe('invalidInput')
  })

  it('with the ore running out on try 3 of 5 stops after exactly 2 tries', () => {
    const { state, pieceId } = stocked({ zeny: 100_000, stacks: { [ELUNIUM]: 2 }, give: { name: 'Cotton_Shirt' } })
    const result = run(state, refineCmd(pieceId, 5))
    expect(result.state.account.storage.pieces[pieceId]?.refine).toBe(2)
    expect(result.state.account.zeny).toBe(100_000 - 2 * 2000)
    expect(result.state.account.storage.stacks[ELUNIUM]).toBeUndefined()
    expect(result.events?.map((e) => (e.kind === 'refined' ? e.level : -1))).toEqual([1, 2])
  })

  it('refuses fractional, NaN and huge numbers of tries with the very same state and an unchanged rngState', () => {
    const { state, pieceId } = stocked({ zeny: 100_000, stacks: { [ELUNIUM]: 5 }, give: { name: 'Cotton_Shirt' } })
    const frozen = deepFreeze(state)
    for (const times of [1.5, Number.NaN, 1e9]) {
      const result = applyCommand(frozen, data, refineCmd(pieceId, times))
      expect(result.error?.kind).toBe('invalidInput')
      expect(result.state).toBe(frozen)
      expect(result.state.rngState).toBe(state.rngState)
    }
  })

  it('returns the very same state and rngState for an unknown piece and for a piece that cannot be refined', () => {
    const { state, pieceId } = stocked({ zeny: 100_000, stacks: { [ELUNIUM]: 1 }, give: { name: 'Holy_Guard' } })
    const frozen = deepFreeze(state)
    for (const id of ['i99', pieceId]) {
      const result = applyCommand(frozen, data, refineCmd(id))
      expect(result.error?.kind).toBe(id === pieceId ? 'notRefinable' : 'notInStorage')
      expect(result.state).toBe(frozen)
      expect(result.state.rngState).toBe(state.rngState)
    }
  })

  describe('destroying a worn piece leaves no dangling id in its wearer', () => {
    const wornIds = (state: GameState): string[] => Object.values(characterIn(state, 'c1').equipment).filter((id): id is string => id !== undefined)

    /** Wears a +9 piece of `gear` on a gearless Knight, then fails its try; returns the state after. */
    const destroyWorn = (gear: string, ore: number, failChance: number): GameState => {
      const base = addCharacter(debugGame(), data, { ...KNIGHT, gear: [] }).state
      const setup = stocked({ zeny: 100_000, stacks: { [ore]: 1 }, give: { name: gear, refine: 9 } }, base)
      const worn = play(setup.state, data, { kind: 'equip', characterId: 'c1', pieceId: setup.pieceId })
      expect(wornIds(worn)).toContain(setup.pieceId)
      const result = run({ ...worn, rngState: failingSeed(failChance) }, refineCmd(setup.pieceId))
      expect(result.events?.[0]).toMatchObject({ kind: 'refineFailed', result: 'destroyed' })
      expect(result.state.account.storage.pieces[setup.pieceId]).toBeUndefined()
      expect(wornIds(result.state)).not.toContain(setup.pieceId)
      return result.state
    }

    it('a two-handed weapon (it occupies both hands)', () => {
      destroyWorn('Claymore', ORIDECON, 2000)
    })

    it('a shield', () => {
      destroyWorn('Guard', ELUNIUM, 1000)
    })

    it('an accessory: none is refinable in the data, so none can be destroyed', () => {
      for (let id = 0; id < 20_000; id++) {
        const item = data.item(id)
        if (item?.refineable === true) expect(item.slotsWorn).not.toContain('accessory')
      }
      const { state, pieceId } = stocked({ zeny: 100_000, stacks: { [ELUNIUM]: 1 }, give: { name: 'Clip' } })
      const result = applyCommand(state, data, refineCmd(pieceId))
      expect(result.error?.kind).toBe('notRefinable')
      expect(result.state).toBe(state)
    })
  })

  describe('tuning.refineFailure', () => {
    const shirt = (): { state: GameState; pieceId: string } => {
      const setup = stocked({ zeny: 100_000, stacks: { [ELUNIUM]: 5 }, give: { name: 'Cotton_Shirt', refine: 9, cards: ['Poring_Card'] } })
      return { state: { ...setup.state, rngState: failingSeed(1000) }, pieceId: setup.pieceId }
    }

    it('is destroy by default', () => {
      expect(tuning.refineFailure).toBe('destroy')
      const { state, pieceId } = shirt()
      const result = run(state, refineCmd(pieceId))
      expect(result.state.account.storage.pieces[pieceId]).toBeUndefined()
      expect(result.events?.[0]).toMatchObject({ kind: 'refineFailed', result: 'destroyed', lostCards: [itemId(data, 'Poring_Card')] })
    })

    it('downgrade: the piece loses one level and keeps its cards', () => {
      const { state, pieceId } = shirt()
      const result = withFailure('downgrade', () => run(state, refineCmd(pieceId)))
      expect(result.state.account.storage.pieces[pieceId]).toEqual({ id: pieceId, itemId: itemId(data, 'Cotton_Shirt'), refine: 8, cards: [itemId(data, 'Poring_Card')] })
      expect(result.events?.[0]).toMatchObject({ kind: 'refineFailed', result: 'downgraded', lostCards: [], level: 8 })
      expect(result.state.account.zeny).toBe(100_000 - 2000)
    })

    it('keep: nothing is lost but the fee and the ore', () => {
      const { state, pieceId } = shirt()
      const result = withFailure('keep', () => run(state, refineCmd(pieceId)))
      expect(result.state.account.storage.pieces[pieceId]).toEqual(state.account.storage.pieces[pieceId])
      expect(result.events?.[0]).toMatchObject({ kind: 'refineFailed', result: 'kept', lostCards: [], level: 9 })
      expect(result.state.account.zeny).toBe(100_000 - 2000)
      expect(result.state.account.storage.stacks[ELUNIUM]).toBe(4)
    })
  })
})

describe('refining in a live fight (Review Focus 1)', () => {
  const fighting = (): GameState => {
    let state = farmAt(addCharacter(debugGame(), data, KNIGHT).state, data, 'in_sphinx4')
    while (state.parties.p1?.encounter == null) state = advance(state, data, 100).state
    return stocked({ zeny: 100_000, stacks: { [ORIDECON]: 6 } }, state).state
  }

  /** The same fight with the first fighter hurt and low on SP, so a rebuild that reset them to the maximum shows. */
  const hurt = (): GameState => {
    const state = fighting()
    const party = state.parties.p1
    const encounter = party?.encounter
    const fighter = encounter?.players[0]
    if (party === undefined || encounter == null || fighter === undefined) throw new Error('no fight')
    expect(fighter.maxHp).toBeGreaterThan(37)
    expect(fighter.maxSp).toBeGreaterThan(3)
    const wounded = { ...fighter, hp: 37, sp: 3 }
    return { ...state, parties: { ...state.parties, p1: { ...party, encounter: { ...encounter, players: [wounded, ...encounter.players.slice(1)] } } } }
  }

  it('rebuilds the fighter of the character whose weapon was refined, and its next attacks use it', () => {
    const state = hurt()
    const claymore = pieceOf(state, data, 'Claymore').id
    const before = state.parties.p1?.encounter?.players[0]
    const result = run(state, refineCmd(claymore, 3))
    const after = result.state.parties.p1?.encounter?.players[0]
    expect(before?.weapon.refine).toBe(0)
    expect(after?.weapon.refine).toBe(3)
    expect(before).toMatchObject({ hp: 37, sp: 3 })
    expect(after).toMatchObject({ hp: 37, sp: 3 })
    const fresh = playerFighter(characterIn(result.state, 'c1'), result.state, data)
    expect(after?.weapon).toEqual(fresh.weapon)
    expect([after?.atkMin, after?.atkMax, after?.baseAtk]).toEqual([fresh.atkMin, fresh.atkMax, fresh.baseAtk])
    // The fight goes on with the refined weapon.
    const later = advance(result.state, data, 3000).state
    const still = later.parties.p1?.encounter?.players[0]
    if (still !== undefined) expect(still.weapon.refine).toBe(3)
  })

  it('a destroyed weapon leaves the fighter bare-handed', () => {
    let state = hurt()
    const claymore = pieceOf(state, data, 'Claymore').id
    state = run(state, refineCmd(claymore, 5)).state // +5, the safe limit of a level 3 weapon
    expect(state.parties.p1?.encounter?.players[0]).toMatchObject({ hp: 37, sp: 3 })
    const result = run({ ...state, rngState: failingSeed(6000) }, refineCmd(claymore))
    expect(result.state.account.storage.pieces[claymore]).toBeUndefined()
    expect(characterIn(result.state, 'c1').equipment.rightHand).toBeUndefined()
    expect(result.state.parties.p1?.encounter?.players[0]?.weapon.type).toBe('Fist')
    expect(result.state.parties.p1?.encounter?.players[0]).toMatchObject({ hp: 37, sp: 3 })
  })
})

describe('combineOre', () => {
  it('makes 1 Oridecon from 9 rough Oridecon and leaves 4', () => {
    const { state } = stocked({ stacks: { [ROUGH_ORIDECON]: 9 } })
    const result = run(state, { kind: 'combineOre', oreItemId: 984, amount: 5 })
    expect(result.state.account.storage.stacks[ORIDECON]).toBe(1)
    expect(result.state.account.storage.stacks[ROUGH_ORIDECON]).toBe(4)
    expect(applyCommand(result.state, data, { kind: 'combineOre', oreItemId: 984, amount: 1 }).error).toMatchObject({ kind: 'notEnoughInStorage', have: 4 })
    expect(applyCommand(state, data, { kind: 'combineOre', oreItemId: 1010, amount: 1 } as never).error?.kind).toBe('invalidInput')
  })
})

describe('combineOre, more', () => {
  it('makes 1 Elunium from 9 rough Elunium (757) and leaves 4', () => {
    const { state } = stocked({ stacks: { [757]: 9 } })
    const result = run(state, { kind: 'combineOre', oreItemId: ELUNIUM, amount: 5 })
    expect(result.state.account.storage.stacks[ELUNIUM]).toBe(1)
    expect(result.state.account.storage.stacks[757]).toBe(4)
  })

  it('refuses an amount of 0, -1 or 1.5 with the very same state', () => {
    const { state } = stocked({ stacks: { [ROUGH_ORIDECON]: 9 } })
    for (const amount of [0, -1, 1.5]) {
      const result = applyCommand(state, data, { kind: 'combineOre', oreItemId: ORIDECON, amount })
      expect(result.error?.kind).toBe('invalidInput')
      expect(result.state).toBe(state)
    }
  })
})

describe("Whitesmith's Weapon Refine", () => {
  it('has the chance of skill.cpp:10646-10650: chance / 100 + (job level - 50) / 2, truncated', () => {
    expect(weaponRefinePercent(6000, 70)).toBe(70)
    expect(weaponRefinePercent(10_000, 50)).toBe(100)
    expect(weaponRefinePercent(10_000, 1)).toBe(76)
    expect(weaponRefinePercent(2000, 51)).toBe(20)
    expect(weaponRefinePercent(2000, 49)).toBe(20)
    expect(weaponRefinePercent(1000, 48)).toBe(9)
  })

  const withSmith = (jobLevel: number, skillLevel: number): GameState =>
    addCharacter(debugGame(), data, { job: 'Whitesmith', baseLevel: 99, jobLevel, skills: { WS_WEAPONREFINE: skillLevel } }).state

  it('the best smith refines weapons below its skill level for no fee, at its own chance', () => {
    let state = withSmith(70, 10)
    state = addCharacter(state, data, { job: 'Whitesmith', baseLevel: 99, jobLevel: 60, skills: { WS_WEAPONREFINE: 10 }, name: 'Second' }).state
    expect(refineQuote(piece('Knife', 7), state, data)).toMatchObject({ ratePer10000: 7000, zeny: 0, smithId: 'c1', safe: false })
    expect(refineQuote(piece('Claymore', 0), state, data)).toMatchObject({ ratePer10000: 10_000, zeny: 0, smithId: 'c1', safe: true })
    // Armour is not a weapon.
    expect(refineQuote(piece('Cotton_Shirt', 0), state, data)).toMatchObject({ zeny: 2000, smithId: null })
  })

  it('leaves weapons at or above its skill level, and steps it would do worse than the NPC, to the NPC', () => {
    expect(refineQuote(piece('Knife', 3), withSmith(70, 3), data)).toMatchObject({ ratePer10000: 10_000, zeny: 50, smithId: null })
    expect(refineQuote(piece('Knife', 2), withSmith(70, 3), data)).toMatchObject({ zeny: 0, smithId: 'c1' })
    // Job level 30: 100 - 10 = 90 on a safe step, worse than the NPC's 100.
    expect(refineQuote(piece('Knife', 0), withSmith(30, 10), data)).toMatchObject({ ratePer10000: 10_000, zeny: 50, smithId: null })
  })

  it('the command uses the smith: only the ore is spent', () => {
    const { state, pieceId } = stocked({ stacks: { [PHRACON]: 1 }, give: { name: 'Knife' } }, withSmith(70, 10))
    const result = run(state, refineCmd(pieceId))
    expect(result.state.account.storage.pieces[pieceId]?.refine).toBe(1)
    expect(result.state.account.zeny).toBe(0)
    expect(result.state.account.storage.stacks[PHRACON]).toBeUndefined()
  })

  it('a smith whose try fails (destroy mode) has used up the ore and no zeny', () => {
    const { state, pieceId } = stocked({ stacks: { [PHRACON]: 1 }, give: { name: 'Knife', refine: 9 } }, withSmith(70, 10))
    // Job level 70 at +9 (NPC chance 20%): the smith's chance is 30%.
    expect(refineQuote(piece('Knife', 9), state, data)).toMatchObject({ ratePer10000: 3000, zeny: 0, smithId: 'c1' })
    const result = run({ ...state, rngState: failingSeed(3000) }, refineCmd(pieceId))
    expect(result.events?.[0]).toMatchObject({ kind: 'refineFailed', result: 'destroyed', level: 9 })
    expect(result.state.account.storage.pieces[pieceId]).toBeUndefined()
    expect(result.state.account.zeny).toBe(0)
    expect(result.state.account.storage.stacks[PHRACON]).toBeUndefined()
  })
})
