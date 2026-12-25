import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { OWED_ZENY_SAVE_0_2_2, OWED_ZENY_SAVE_0_3_0 } from './owed-zeny-save.fixture.ts'
import { packText, unpackText } from './pack.ts'
import { shapeProblem as releasedProblem } from './released-save-check.js'
import { parseSave, serializeSave } from './serialize.ts'

/**
 * Repair after 0.3.0: a party that owed zeny for time off the screen kept the whole sum when one of its members was
 * changed, and the save check refuses that. The app then stopped saving; 0.2.0 to 0.2.2 could still send such a game to
 * the online save. The writing is repaired in background/rates.ts; here the reader pays the debt and goes on.
 */
const data = loadTestData()
type Json = Record<string, any>
const rawOf = (text: string): Json => {
  const unpacked = unpackText(text)
  if ('error' in unpacked) throw new Error(unpacked.detail)
  return JSON.parse(unpacked.text) as Json
}
const read = (raw: Json) => parseSave(packText(JSON.stringify(raw)), undefined, data)
/** The 0.3.0 save with something else in it. */
const with030 = (change: (save: Json) => void) => {
  const save = rawOf(OWED_ZENY_SAVE_0_3_0)
  change(save)
  return read(save)
}
const problemOf = (result: ReturnType<typeof parseSave>): string | null => ('error' in result ? result.detail : null)

describe('a save with zeny still owed', () => {
  it('written by 0.3.0 loads, the debt is paid once and nothing else changes', () => {
    const before = rawOf(OWED_ZENY_SAVE_0_3_0)
    expect(before.parties.p2.background.carry.zeny).toBeCloseTo(-82_374.0627, 3)
    const result = parseSave(OWED_ZENY_SAVE_0_3_0, undefined, data)
    if ('error' in result) throw new Error(result.detail)
    expect(result.state.account.zeny).toBe(2_000_000 - 82_374)
    expect(result.state.parties.p2!.background!.carry.zeny).toBeCloseTo(-0.0627, 3)
    expect(result.repairs).toEqual(['Paid 82374 zeny that party Smith still owed'])
    before.account.zeny = result.state.account.zeny
    before.parties.p2.background.carry.zeny = result.state.parties.p2!.background!.carry.zeny
    expect(result.state).toEqual(before)
  })

  it('saved again it is a save that 0.3.0 reads too, and loading it once more pays nothing', () => {
    const first = parseSave(OWED_ZENY_SAVE_0_3_0, undefined, data)
    if ('error' in first) throw new Error(first.detail)
    expect(releasedProblem(first.state)).toBeNull()
    expect(parseSave(serializeSave(first.state), undefined, data)).toEqual({ state: first.state })
  })

  it('written by 0.2.2 (an online save) loads as well', () => {
    const result = parseSave(OWED_ZENY_SAVE_0_2_2, undefined, data)
    if ('error' in result) throw new Error(result.detail)
    expect(result.state.account.zeny).toBe(2_000_000 - 82_374)
  })

  it('the purse is emptied but never goes below 0', () => {
    const result = with030((save) => void (save.account.zeny = 500))
    if ('error' in result) throw new Error(result.detail)
    expect(result.state.account.zeny).toBe(0)
    expect(result.state.parties.p2!.background!.carry.zeny).toBeCloseTo(-0.0627, 3)
    expect(result.repairs).toEqual(['Paid 500 of 82374 zeny that party Smith still owed'])
  })

  it('two parties that owe pay from the same purse', () => {
    const result = with030((save) => {
      save.account.zeny = 100_000
      save.parties.p1.background ??= structuredClone(save.parties.p2.background)
      save.parties.p1.background.carry.zeny = -60_000.5
    })
    if ('error' in result) throw new Error(result.detail)
    expect(result.state.account.zeny).toBe(0)
  })
})

describe('any other fault is refused as before', () => {
  const fraction = 'parties.p2.background.carry.zeny: expected a fraction above -1 and below 1'
  it.each([
    ['zeny owed to the party', (save: Json) => void (save.parties.p2.background.carry.zeny = 82_374.5), fraction],
    ['a debt beyond every real one', (save: Json) => void (save.parties.p2.background.carry.zeny = -1_000_000_001), fraction],
    ['a debt that is a text', (save: Json) => void (save.parties.p2.background.carry.zeny = '-5000'), fraction],
    ['no debt at all', (save: Json) => void delete save.parties.p2.background.carry.zeny, fraction]
  ])('%s', (_, change, problem) => {
    expect(problemOf(with030(change))).toBe(problem)
  })
  it.each([
    ['a purse that is no number', (save: Json) => void (save.account.zeny = 'much')],
    ['a purse below 0', (save: Json) => void (save.account.zeny = -1)],
    ['another field of the party', (save: Json) => void (save.parties.p2.background.carry.deaths = 7)],
    ['another part of the save', (save: Json) => void (save.clockMs = -1)]
  ])('%s beside the debt', (_, change) => {
    expect(problemOf(with030(change))).not.toBeNull()
  })
})
