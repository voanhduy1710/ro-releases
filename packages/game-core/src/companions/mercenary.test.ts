import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { advance } from '../engine/advance.ts'
import { applyCommand } from '../engine/commands.ts'
import { openDraft } from '../engine/draft.ts'
import type { GameEvent } from '../fight/events.ts'
import type { GameState } from '../state/types.ts'
import { gradeRule, MERCENARY_CONTRACT_MS, mercenaryRow, onMercenaryDied } from './mercenary.ts'
import { gameWith, withCharacter, withStorage } from './test-kit.ts'

const data = loadTestData()
const HOUR = 3_600_000

const hireGrade3 = { kind: 'hireMercenary', characterId: 'c1', type: 'Archer', grade: 3, autoRenew: true } as const
const archer = (baseLevel: number, zeny: number) => withStorage(withCharacter(gameWith(data), 'c1', { baseLevel }), {}, zeny)

function hired(state: GameState, command: Parameters<typeof applyCommand>[2] = hireGrade3): GameState {
  const result = applyCommand(state, data, command)
  if (result.error !== null) throw new Error(result.error.message)
  return result.state
}

const fees = (events: GameEvent[]) => events.filter((e) => e.kind === 'mercenaryHired')

describe('gradeRule (npc/other/mercenary_rent.txt:48-52, 155-207)', () => {
  it('grade 3 needs base level 35 and 21,000 zeny', () => {
    expect(gradeRule(3)).toEqual({ baseLevel: 35, zeny: 21_000, loyalty: 0, loyaltyCost: 0 })
  })
  it('grades 7, 8 and 9 need loyalty 50, 100 and 300 (the plan said 8, 9, 10); grade 9 is capped at level 90', () => {
    expect(gradeRule(7)).toEqual({ baseLevel: 75, zeny: 49_000, loyalty: 50, loyaltyCost: 0 })
    expect(gradeRule(8)).toEqual({ baseLevel: 85, zeny: 56_000, loyalty: 100, loyaltyCost: 0 })
    expect(gradeRule(9)).toEqual({ baseLevel: 90, zeny: 63_000, loyalty: 300, loyaltyCost: 0 })
  })
  it('grade 10 needs level 90 (not 105), no zeny, 500 loyalty, and costs 400 loyalty (the plan said 70,000 zeny and 300)', () => {
    expect(gradeRule(10)).toEqual({ baseLevel: 90, zeny: 0, loyalty: 500, loyaltyCost: 400 })
  })
  it('finds the data row of each scroll', () => {
    expect(mercenaryRow(data, 'Archer', 1)?.id).toBe(6017)
    expect(mercenaryRow(data, 'Archer', 10)?.id).toBe(6026)
    expect(mercenaryRow(data, 'Lancer', 1)?.id).toBe(6027)
    expect(mercenaryRow(data, 'Swordman', 10)?.id).toBe(6046)
  })
})

describe('hireMercenary', () => {
  it('refuses a base level, zeny or loyalty too low', () => {
    expect(applyCommand(archer(34, 100_000), data, hireGrade3).error).toMatchObject({ kind: 'baseLevelTooLow', need: 35, have: 34 })
    expect(applyCommand(archer(35, 20_999), data, hireGrade3).error).toMatchObject({ kind: 'notEnoughZeny', need: 21_000, have: 20_999 })
    const grade10 = { ...hireGrade3, grade: 10 }
    expect(applyCommand(archer(99, 0), data, grade10).error).toMatchObject({ kind: 'loyaltyTooLow', need: 500, have: 0 })
    const loyal = withCharacter(archer(89, 0), 'c1', { mercenaryLoyalty: { Archer: 500, Lancer: 0, Swordman: 0 } })
    expect(applyCommand(loyal, data, grade10).error).toMatchObject({ kind: 'baseLevelTooLow', need: 90 })
  })

  it('hires with HP and SP of the data row for 30 minutes and takes the fee', () => {
    const result = applyCommand(archer(40, 50_000), data, hireGrade3)
    expect(result.error).toBeNull()
    const row = mercenaryRow(data, 'Archer', 3)
    expect(result.state.characters.c1?.mercenary).toEqual({ mercId: 6019, hp: row?.hp, sp: row?.sp, contractEndsAtMs: 1_800_000, kills: 0 })
    expect(result.state.account.zeny).toBe(29_000)
    expect(applyCommand(result.state, data, hireGrade3).error).toMatchObject({ rule: 'hasMercenary' })
  })

  it('grade 10 costs 400 loyalty and no zeny', () => {
    const loyal = withCharacter(archer(90, 0), 'c1', { mercenaryLoyalty: { Archer: 500, Lancer: 0, Swordman: 0 } })
    const state = hired(loyal, { ...hireGrade3, grade: 10, autoRenew: false })
    expect(state.characters.c1?.mercenaryLoyalty).toEqual({ Archer: 100, Lancer: 0, Swordman: 0 })
    expect(state.characters.c1?.mercenary?.mercId).toBe(6026)
  })
})

describe('contracts over game time', () => {
  it('a contract started at clock 0 ends at 1,800,000; with autoRenew a new one runs to 3,600,000 and loyalty is +1', () => {
    const state = hired(archer(40, 100_000))
    expect(MERCENARY_CONTRACT_MS).toBe(1_800_000)
    const before = advance(state, data, 1_799_999).state
    expect(before.characters.c1?.mercenary?.contractEndsAtMs).toBe(1_800_000)
    const renewed = advance(state, data, 1_800_000)
    expect(renewed.state.characters.c1?.mercenary?.contractEndsAtMs).toBe(3_600_000)
    expect(renewed.state.characters.c1?.mercenaryLoyalty?.Archer).toBe(1)
    expect(renewed.state.account.zeny).toBe(100_000 - 2 * 21_000)
    expect(renewed.events.map((e) => e.kind)).toEqual(['mercenaryLeft', 'mercenaryHired'])
  })

  it('without autoRenew the mercenary leaves and the order is dropped', () => {
    const state = hired(archer(40, 100_000), { ...hireGrade3, autoRenew: false })
    const after = advance(state, data, 2 * HOUR).state.characters.c1
    expect(after).toMatchObject({ mercenary: null, mercenaryOrder: null, mercenaryLoyalty: { Archer: 1, Lancer: 0, Swordman: 0 } })
  })

  it('8 hours with autoRenew: 16 contracts cover them (the hire and 15 renewals); the 17th starts at the very 8-hour mark', () => {
    const state = hired(archer(40, 1_000_000))
    const almost = advance(state, data, 8 * HOUR - 1)
    // The hire is paid by the command; advance pays the renewals.
    expect(1 + fees(almost.events).length).toBe(16)
    expect(almost.state.account.zeny).toBe(1_000_000 - 16 * 21_000)
    const full = advance(state, data, 8 * HOUR)
    expect(1 + fees(full.events).length).toBe(17)
    expect(full.state.characters.c1?.mercenaryLoyalty?.Archer).toBe(16)
  })

  it('zeny running out: one upkeepStopped, the order is kept and tried every 30 minutes, and it resumes when zeny is back', () => {
    // Zeny for the hire and two renewals.
    const state = hired(archer(40, 3 * 21_000))
    const broke = advance(state, data, 4 * HOUR)
    expect(fees(broke.events).map((e) => e.atMs)).toEqual([1_800_000, 3_600_000])
    expect(broke.events.filter((e) => e.kind === 'upkeepStopped')).toEqual([
      { kind: 'upkeepStopped', atMs: 5_400_000, characterId: 'c1', companion: 'mercenary', reason: 'noZeny' }
    ])
    const c1 = broke.state.characters.c1
    expect(c1?.mercenary).toBeNull()
    expect(c1?.mercenaryOrder).toMatchObject({ type: 'Archer', grade: 3, autoRenew: true, retryAtMs: 5_400_000 + 6 * MERCENARY_CONTRACT_MS, upkeepStopped: 'noZeny' })
    expect(broke.state.account.zeny).toBe(0)

    const paid = withStorage(broke.state, {}, 21_000)
    // Tried at 5.4, 7.2, 9.0, 10.8, 12.6 and 14.4 million ms; the next try, at 16.2 million, is paid.
    const back = advance(paid, data, 2_000_000)
    expect(fees(back.events).map((e) => e.atMs)).toEqual([5_400_000 + 6 * MERCENARY_CONTRACT_MS])
    expect(back.events.filter((e) => e.kind === 'upkeepStopped')).toEqual([])
    expect(back.state.characters.c1?.mercenaryOrder?.upkeepStopped).toBeNull()
  })

  it('dismissMercenary sends it away with no loyalty change and drops the order', () => {
    const state = hired(archer(40, 100_000))
    const result = applyCommand(state, data, { kind: 'dismissMercenary', characterId: 'c1' })
    expect(result.state.characters.c1).toMatchObject({ mercenary: null, mercenaryOrder: null })
    expect(result.state.characters.c1?.mercenaryLoyalty?.Archer ?? 0).toBe(0)
    expect(applyCommand(result.state, data, { kind: 'dismissMercenary', characterId: 'c1' }).error).toMatchObject({ rule: 'noMercenary' })
  })

  it('onMercenaryDied: −1 loyalty (never below 0); with autoRenew the order waits for the next fight start (stage 6 Task 5)', () => {
    const state = withCharacter(hired(archer(40, 100_000)), 'c1', { mercenaryLoyalty: { Archer: 5, Lancer: 0, Swordman: 0 } })
    const draft = openDraft({ ...state, clockMs: 1_000 })
    expect(onMercenaryDied(draft, data, 'c1')).toMatchObject({ kind: 'mercenaryLeft', reason: 'died' })
    expect(draft.state.characters.c1?.mercenaryLoyalty?.Archer).toBe(4)
    expect(draft.state.characters.c1?.mercenaryOrder).toMatchObject({ autoRenew: true, retryAtMs: null })
    // Idle (no fight starts): nothing is hired by upkeep alone; companions/combatant.test.ts has the fight-start hire.
    const next = advance(draft.state, data, HOUR)
    expect(next.state.characters.c1?.mercenary).toBeNull()
    expect(MERCENARY_CONTRACT_MS).toBe(1_800_000)
  })
})
