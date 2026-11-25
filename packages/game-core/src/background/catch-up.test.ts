import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { advance } from '../engine/advance.ts'
import { KNIGHT, addCharacter, characterIn, debugGame, farmAt, play } from '../engine/test-kit.ts'
import { REBIRTH_JOB } from '../jobs/job-change-table.ts'
import type { Character, GameState } from '../state/types.ts'
import { catchUp, emptyPartySummary, startCatchUp, stepCatchUp, type CatchUpSummary } from './catch-up.ts'
import { measureCount } from './rates.ts'
import { plannedNovice, potionSwordman } from './test-kit.ts'

const data = loadTestData()
const MINUTE = 60_000
const HOUR = 3_600_000
const RED_POTION = 501

/** All the exp of one track a character has gathered, levels counted. */
function total(character: Character, kind: 'base' | 'job'): number {
  const table = data.expTable(character.job, kind)?.exp ?? []
  let sum = kind === 'base' ? character.baseExp : character.jobExp
  for (let level = 1; level < (kind === 'base' ? character.baseLevel : character.jobLevel); level++) sum += table[level - 1] ?? 0
  return sum
}

/** p1 a potion Swordman on pay_dun00 (town trips), p2 a levelling Novice on prt_fild08, p3 a Knight on prt_fild08. */
function three(seed = 2): GameState {
  let state = potionSwordman(data, 'pay_dun00', 40, 30, seed)
  state = play(state, data, { kind: 'createCharacter', name: 'Novice', gender: 'Male', hair: { style: 1, color: 1 }, buildPlan: 'swordman' })
  state = farmAt(state, data, 'prt_fild08', 'p2')
  state = addCharacter(state, data, KNIGHT).state
  return farmAt(state, data, 'prt_fild08', 'p3')
}

/** A catch-up of `totalMs` made in steps of at most `stepMs`. */
function stepped(state: GameState, totalMs: number, stepMs: number): { state: GameState; summary: CatchUpSummary; steps: number } {
  let run = startCatchUp(state, totalMs)
  let steps = 0
  while (run.doneMs < run.totalMs) {
    run = stepCatchUp(run, data, stepMs)
    steps++
  }
  return { state: run.state, summary: run.summary, steps }
}

describe('catchUp (contract A4, stage 4 Task 7)', () => {
  it('0 ms: the very same state and an empty summary for every party', () => {
    const state = three()
    for (const ms of [0, -5, 0.5, Number.NaN]) {
      const result = catchUp(state, data, ms)
      expect(result.state).toBe(state)
      expect(result.summary).toEqual({ elapsedMs: 0, parties: { p1: emptyPartySummary(), p2: emptyPartySummary(), p3: emptyPartySummary() } })
    }
  })

  it('gives the state advance(…, []) gives without events (the app skip path), and the clock moves by exactly the time', () => {
    const state = three()
    const { state: after } = catchUp(state, data, 5 * HOUR + 7)
    expect(after).toEqual(advance(state, data, 5 * HOUR + 7, [], { collectEvents: false }).state)
    expect(after.clockMs).toBe(state.clockMs + 5 * HOUR + 7)
  })

  it('the same call twice gives equal results, and the state given is not changed', () => {
    const state = three(5)
    const text = JSON.stringify(state)
    const first = catchUp(state, data, 3 * HOUR)
    expect(catchUp(state, data, 3 * HOUR)).toEqual(first)
    expect(JSON.stringify(state)).toBe(text)
  })

  it('stepCatchUp in any steps ends in the very same state and summary as one catchUp (the resumable form)', () => {
    const state = three(3)
    const once = catchUp(state, data, 6 * HOUR)
    for (const stepMs of [HOUR, 17 * MINUTE + 3, 2.5 * HOUR]) {
      const cut = stepped(state, 6 * HOUR, stepMs)
      expect(cut.state).toEqual(once.state)
      expect(cut.summary).toEqual(once.summary)
    }
    // A run that is done comes back as it is; a step never goes past the end.
    const done = stepCatchUp(startCatchUp(state, 10), data, 1_000)
    expect(done.doneMs).toBe(10)
    expect(stepCatchUp(done, data, 1_000)).toBe(done)
  })

  it('the summary: exp equals the change in each character exp (levels counted), level-ups add up, the parties did things', () => {
    const state = three(4)
    const { state: after, summary } = catchUp(state, data, 5 * HOUR)
    expect(summary.elapsedMs).toBe(5 * HOUR)
    for (const [partyId, party] of Object.entries(summary.parties)) {
      for (const id of state.parties[partyId]?.members ?? []) {
        const before = characterIn(state, id)
        const now = characterIn(after, id)
        expect(party.exp[id] ?? { base: 0, job: 0 }).toEqual({ base: total(now, 'base') - total(before, 'base'), job: total(now, 'job') - total(before, 'job') })
        for (const kind of ['base', 'job'] as const) {
          const lines = party.levelUps.filter((line) => line.characterId === id && line.kind === kind)
          const gained = lines.reduce((sum, line) => sum + line.to - line.from, 0)
          expect(gained).toBe(kind === 'base' ? now.baseLevel - before.baseLevel : now.jobLevel - before.jobLevel)
        }
      }
      expect(party.kills).toBeGreaterThan(0)
      expect(Number.isSafeInteger(party.zenyEarned) && party.zenyEarned >= 0).toBe(true)
      expect(Number.isSafeInteger(party.zenySpent) && party.zenySpent >= 0).toBe(true)
    }
    // The Novice levelled, the Swordman went to town for potions and paid for them.
    expect(summary.parties.p2?.levelUps.length).toBeGreaterThan(0)
    expect(summary.parties.p1?.townTrips).toBeGreaterThan(0)
    expect(summary.parties.p1?.zenySpent).toBeGreaterThan(0)
    // Every piece rolled is a piece of its item in the drops.
    for (const party of Object.values(summary.parties)) {
      for (const pieceId of party.pieces) {
        const piece = after.account.storage.pieces[pieceId]
        if (piece !== undefined) expect(party.drops[piece.itemId]).toBeGreaterThan(0)
      }
    }
  })

  for (const [name, build, toJob, reset] of [
    ['a job change', { job: 'Novice', baseLevel: 10, jobLevel: 10 }, 'Swordman', ['job']],
    ['Rebirth', { ...KNIGHT, baseLevel: 99, jobLevel: 50 }, REBIRTH_JOB, ['base', 'job']]
  ] as const) {
    it(`${name} inside the span (a hand-made save: by default a waiting character is in no party): exp is what was earned, the reset taken out`, () => {
      let state = addCharacter(debugGame(7), data, build).state
      state = farmAt(state, data, 'prt_fild08')
      state = { ...state, characters: { ...state.characters, c1: { ...characterIn(state, 'c1'), jobChange: { toJob, readyAtMs: 40 * MINUTE } } } }
      const { state: after, summary } = catchUp(state, data, 2 * HOUR)
      expect(characterIn(after, 'c1').job).toBe(toJob)
      // "Done while you were away" (stage 5 Task 13): the change, at its moment.
      expect(summary.jobChanges).toEqual([{ characterId: 'c1', job: toJob, atMs: 40 * MINUTE }])
      // The state just before the change, at its moment.
      const atChange = characterIn(advance(state, data, 40 * MINUTE, [], { jobChangesHandled: true }).state, 'c1')
      const before = characterIn(state, 'c1')
      const now = characterIn(after, 'c1')
      const earned = summary.parties.p1?.exp.c1 ?? { base: 0, job: 0 }
      for (const kind of ['base', 'job'] as const) {
        const expected = (reset as readonly string[]).includes(kind) ? total(atChange, kind) - total(before, kind) + total(now, kind) : total(now, kind) - total(before, kind)
        expect(earned[kind]).toBe(expected)
      }
      // The level lines start again from 1 after the reset.
      const jobLines = summary.parties.p1?.levelUps.filter((line) => line.kind === 'job') ?? []
      if (jobLines.length > 0) expect(jobLines.at(-1)?.to).toBe(now.jobLevel)
      for (const line of jobLines) expect(line.to).toBeGreaterThan(line.from)
    })
  }

  it('a hold after 3 wipes is an alert at its exact moment; a held party then uses no time and is measured no more', () => {
    const state = plannedNovice(data, 'in_sphinx4')
    const { state: after, summary } = catchUp(state, data, 2 * HOUR)
    const held = advance(state, data, 2 * HOUR, []).events.filter((e) => e.kind === 'partyHeld')
    expect(held).toHaveLength(1)
    expect(summary.parties.p1?.alerts).toEqual([{ kind: 'held', atMs: held[0]?.atMs }])
    expect(summary.parties.p1?.wipes).toBe(3)
    // A solo Novice dies only in its wipes: one death each, none counted twice (rate deaths leave wipes out).
    expect(summary.parties.p1?.deaths).toBe(3)
    expect(after.parties.p1?.activity).toEqual({ kind: 'held', reason: 'wipes' })

    const later = catchUp(after, data, 10 * HOUR)
    expect(later.state.parties.p1).toBe(after.parties.p1)
    expect(measureCount(later.state, 'p1')).toBe(measureCount(after, 'p1'))
    expect(later.summary.parties.p1).toEqual(emptyPartySummary())
  })
})

describe('Review Focus 5: two parties need the same zeny at the same moment', () => {
  /** Two Knights, each restocking 100 Red Potions, none carried or stored, and the zeny for 100 in the purse. */
  function rivals(seed: number): GameState {
    let state = debugGame(seed)
    for (const name of ['First', 'Second']) state = addCharacter(state, data, { ...KNIGHT, name }).state
    const price = data.item(RED_POTION)?.buy ?? 0
    expect(100 * price).toBe(5_000)
    state = play(
      state,
      data,
      { kind: 'setRestock', characterId: 'c1', rules: [{ itemId: RED_POTION, amount: 100 }] },
      { kind: 'setRestock', characterId: 'c2', rules: [{ itemId: RED_POTION, amount: 100 }] },
      { kind: 'debugGiveZeny', amount: 100 * price }
    )
    expect(state.account.zeny).toBe(5_000)
    expect(state.account.storage.stacks[RED_POTION] ?? 0).toBe(0)
    return farmAt(farmAt(state, data, 'prt_fild08', 'p1'), data, 'prt_fild08', 'p2')
  }

  it('p1 restocks, p2 gets restockFailed, zeny never below 0, and another seed gives the same outcome', () => {
    const outcome = (seed: number) => {
      const { state, summary } = catchUp(rivals(seed), data, 30 * MINUTE)
      return {
        p1: characterIn(state, 'c1').carried[RED_POTION] ?? 0,
        p2: characterIn(state, 'c2').carried[RED_POTION] ?? 0,
        zeny: state.account.zeny,
        p2Activity: state.parties.p2?.activity,
        p1Alerts: summary.parties.p1?.alerts.map((a) => a.kind),
        p2Alerts: summary.parties.p2?.alerts.map((a) => a.kind),
        spent: [summary.parties.p1?.zenySpent, summary.parties.p2?.zenySpent]
      }
    }
    const first = outcome(1)
    expect(first.p1).toBeLessThanOrEqual(100)
    expect(first.p1).toBeGreaterThan(90)
    expect(first).toMatchObject({ p2: 0, p2Activity: { kind: 'held', reason: 'restockFailed' }, p1Alerts: [], p2Alerts: ['restockFailed'], spent: [5_000, 0] })
    expect(first.zeny).toBe(0)
    expect(outcome(9)).toEqual(first)
  })
})
