import { applyCommand, createNewGame, emptyPartySummary, type CatchUpSummary, type GameState, type Party } from '@ro-idle/game-core'
import { describe, expect, it, vi } from 'vitest'

// The away notice's wording belongs to store/away.ts (another branch rewords it): reworded here, so the Welcome back
// line is shown to be built from the data, never by cutting words out of that sentence.
vi.mock('../../store/away.ts', async () => {
  const actual = await vi.importActual<typeof import('../../store/away.ts')>('../../store/away.ts')
  return { ...actual, awayText: (away: { awayMs: number; coveredMs: number }) => `REWORDED ${away.coveredMs}/${away.awayMs}` }
})
import { getGameData } from '../../data/game-data.ts'
import { readableMapName } from '../../data/map-name-table.ts'
import { AWAY_TOP_DROPS, awayJobChangeLines, awaySummaryRows, needsYou, topDrops, welcomeLine } from './summary-text.ts'

const data = getGameData()
const placeName = (map: string): string => readableMapName(map) ?? map
const id = (aegisName: string): number => {
  const item = data.itemByName(aegisName)
  if (item === undefined) throw new Error(`no item ${aegisName}`)
  return item.id
}

/** A game with party p1 "Hunters" (town Payon) and p2 "Farmers" (town Prontera), and characters c1, c2. */
function game(): GameState {
  let state = createNewGame(1)
  for (const name of ['Ann', 'Bob']) {
    const result = applyCommand(state, data, { kind: 'createCharacter', name, gender: 'Male', hair: { style: 1, color: 1 } })
    if (result.error !== null) throw new Error(result.error.message)
    state = result.state
    // Existing roster fixture: qualify the first character before making the next one.
    if (name === 'Ann') state = { ...state, characters: { ...state.characters, c1: { ...state.characters.c1!, baseLevel: 30 } } }
  }
  const party = (partyId: string, name: string, town: string) => ({ ...(state.parties[partyId] as Party), name, town })
  return { ...state, parties: { p1: party('p1', 'Hunters', 'payon'), p2: party('p2', 'Farmers', 'prontera') } }
}

describe('awaySummaryRows (stage 4 Task 7)', () => {
  const summary: CatchUpSummary = {
    elapsedMs: 8 * 3_600_000,
    parties: {
      p2: emptyPartySummary(),
      p1: {
        ...emptyPartySummary(),
        kills: 1_234,
        exp: { c1: { base: 120_000, job: 45_000 } },
        levelUps: [
          { characterId: 'c1', kind: 'base', from: 40, to: 41 },
          { characterId: 'c1', kind: 'job', from: 10, to: 11 },
          { characterId: 'c1', kind: 'base', from: 41, to: 43 }
        ],
        drops: { [id('Jellopy')]: 300, [id('Poring_Card')]: 1, [id('Red_Potion')]: 2 },
        zenyEarned: 0,
        zenySpent: 5_000,
        townTrips: 2,
        deaths: 4,
        wipes: 3,
        alerts: [{ kind: 'held', atMs: 7_000_000 }]
      }
    }
  }

  it('one row per party in id order: exp, levels joined, kills, trips, deaths, the hold flagged with the plan text', () => {
    const rows = awaySummaryRows(summary, game(), data, placeName)
    expect(rows.map((row) => row.partyId)).toEqual(['p1', 'p2'])
    const [hunters, farmers] = rows
    expect(hunters?.name).toBe('Hunters')
    expect(hunters?.expTotal).toEqual({ base: 120_000, job: 45_000 })
    expect(hunters?.levels.map((row) => [row.kind, row.from, row.to])).toEqual([
      ['base', 40, 43],
      ['job', 10, 11]
    ])
    expect(hunters?.flagged).toBe(true)
    expect(hunters?.alerts).toEqual([{ kind: 'held', atMs: 7_000_000, text: 'Hunters is held in Payon after 3 wipes.' }])
    expect([hunters?.kills, hunters?.townTrips, hunters?.deaths, hunters?.wipes]).toEqual([1_234, 2, 4, 3])
    expect(farmers?.flagged).toBe(false)
    expect(farmers?.expTotal).toEqual({ base: 0, job: 0 })
  })

  it('drops: cards first, then by sell price; at most ten', () => {
    const rows = topDrops(summary.parties.p1?.drops ?? {}, data)
    expect(rows[0]).toMatchObject({ itemId: id('Poring_Card'), card: true, amount: 1 })
    for (let n = 2; n < rows.length; n++) expect(rows[n - 1]!.sellEach).toBeGreaterThanOrEqual(rows[n]!.sellEach)
    const many: Record<number, number> = {}
    for (let itemId = 501; itemId < 700; itemId++) if (data.item(itemId) !== undefined) many[itemId] = 1
    expect(Object.keys(many).length).toBeGreaterThan(AWAY_TOP_DROPS)
    expect(topDrops(many, data)).toHaveLength(AWAY_TOP_DROPS)
  })
})

describe('awayJobChangeLines (stage 5 Task 13, "Done while you were away")', () => {
  it('one line per finished change in order; a character with no party is said to be', () => {
    const state = game()
    const out: GameState = { ...state, characters: { c1: { ...state.characters.c1!, partyId: null }, c2: { ...state.characters.c2!, partyId: 'p2' } } }
    const summary: CatchUpSummary = {
      elapsedMs: 1,
      parties: {},
      jobChanges: [
        { characterId: 'c1', job: 'Knight', atMs: 10 },
        { characterId: 'c2', job: 'Novice_High', atMs: 20 }
      ]
    }
    expect(awayJobChangeLines(summary, out, data)).toEqual(['Ann is now a Knight · not in a party yet', `Bob is reborn as a ${data.job('Novice_High')?.displayName}`])
    expect(awayJobChangeLines({ elapsedMs: 1, parties: {} }, out, data)).toEqual([])
    // "an" before a vowel (batch review L-1).
    const acolyte: CatchUpSummary = { elapsedMs: 1, parties: {}, jobChanges: [{ characterId: 'c1', job: 'Acolyte', atMs: 5 }] }
    expect(awayJobChangeLines(acolyte, out, data)).toEqual(['Ann is now an Acolyte · not in a party yet'])
  })
})

describe('homunculus exp in the away rows (final review F3)', () => {
  it('adds a "Homunculus <name>: +N exp" line per owner with levels gained, after the level lines; none without', () => {
    const base = game()
    const c1 = base.characters.c1
    if (c1 === undefined) throw new Error('no c1')
    const state: GameState = { ...base, characters: { ...base.characters, c1: { ...c1, homunculus: { name: 'Lif' } as never } } }
    const summary: CatchUpSummary = {
      elapsedMs: 3_600_000,
      parties: {
        p1: { ...emptyPartySummary(), homunculusExp: { c1: 12_345, c2: 0 }, homunculusLevels: { c1: 2 } },
        p2: emptyPartySummary()
      }
    }
    const rows = awaySummaryRows(summary, state, data, placeName)
    expect(rows[0]?.homunculi).toEqual([{ characterId: 'c1', name: 'Lif', exp: 12_345, levels: 2, text: 'Homunculus Lif: +12,345 exp (+2 levels)' }])
    expect(rows[1]?.homunculi).toEqual([])
  })
})

describe('needsYou (Task 6.2, "Needs you" first)', () => {
  function needy(): GameState {
    const base = game()
    const p1 = base.parties.p1!
    const p2 = base.parties.p2!
    return {
      ...base,
      parties: {
        p1: { ...p1, activity: { kind: 'held', reason: 'wipes' }, wipeStreak: 3 },
        p2: { ...p2, activity: { kind: 'held', reason: 'restockFailed' } }
      },
      characters: {
        ...base.characters,
        c1: { ...base.characters.c1!, statPoints: 12, skillPoints: 0 },
        c2: { ...base.characters.c2!, statPoints: 0, skillPoints: 0, partyId: null }
      }
    }
  }
  const summary: CatchUpSummary = {
    elapsedMs: 3_600_000,
    parties: { p1: { ...emptyPartySummary(), levelUps: [{ characterId: 'c1', kind: 'base', from: 30, to: 31 }] } },
    jobChanges: [{ characterId: 'c2', job: 'Swordman', atMs: 10 }]
  }

  it('held first (Resume, bad), then a failed restock (bad), then job changes and unspent points (warn)', () => {
    const rows = needsYou(summary, needy(), data)
    expect(rows.map((row) => [row.kind, row.tone])).toEqual([
      ['held', 'bad'],
      ['restockFailed', 'bad'],
      ['jobDone', 'warn'],
      ['points', 'warn']
    ])
    const [held, restock, job, points] = rows
    expect(held?.text).toBe('Hunters is held after 3 wipes')
    expect(held?.action).toEqual({ label: 'Resume', command: { kind: 'resumeParty', partyId: 'p1' } })
    expect(restock?.text).toBe('Farmers could not buy its restock items')
    expect(restock?.action.label).toBe('Restock')
    // Routes carry no `at` nonce: the sheet adds one at the tap.
    expect(restock?.action.route).toBe('/character?tab=rules&id=c2')
    expect(job?.text).toBe('Bob is now a Swordman · not in a party yet')
    expect(job?.action.route).toBe('/character?tab=status&id=c2')
    expect(points?.text).toBe('Ann has 12 status points to spend')
    expect(points?.action).toMatchObject({ label: 'Spend' })
    expect(points?.action.route).toBe('/character?tab=status&id=c1')
  })

  it('points only for a character who levelled while away: old unspent points alone do not nag', () => {
    const base = game()
    const state: GameState = {
      ...base,
      characters: { c1: { ...base.characters.c1!, statPoints: 7, skillPoints: 0 }, c2: { ...base.characters.c2!, statPoints: 0, skillPoints: 2 } }
    }
    const quiet = needsYou({ elapsedMs: 1, parties: { p1: emptyPartySummary() } }, state, data)
    expect(quiet).toEqual([])
    const levelled = needsYou({ elapsedMs: 1, parties: { p2: { ...emptyPartySummary(), levelUps: [{ characterId: 'c2', kind: 'job', from: 5, to: 7 }] } } }, state, data)
    expect(levelled.map((row) => row.text)).toEqual(['Bob has 2 skill points to spend'])
  })

  it('nothing needs you in a quiet game', () => {
    const base = game()
    const quiet: GameState = { ...base, characters: Object.fromEntries(Object.entries(base.characters).map(([key, c]) => [key, { ...c, statPoints: 0, skillPoints: 0 }])) }
    expect(needsYou({ elapsedMs: 1, parties: {} }, quiet, data)).toEqual([])
  })

  it('skill points alone send you to Skills', () => {
    const base = game()
    const state: GameState = { ...base, characters: { c1: { ...base.characters.c1!, statPoints: 0, skillPoints: 1 } } }
    const rows = needsYou({ elapsedMs: 1, parties: { p1: { ...emptyPartySummary(), levelUps: [{ characterId: 'c1', kind: 'job', from: 1, to: 2 }] } } }, state, data)
    expect(rows.map((row) => row.text)).toEqual(['Ann has 1 skill point to spend'])
    expect(rows[0]?.action.route).toMatch(/tab=skills/)
  })
})

describe('away drops and lines (Task 6.2)', () => {
  it('merges drops that share one name: "Club ×7, Club ×3" is "Club ×10"', () => {
    const rows = topDrops({ 1501: 7, 1503: 3 }, data)
    expect(rows.map((row) => row.text)).toEqual(['Club ×10'])
    expect(rows[0]).toMatchObject({ itemId: 1501, amount: 10 })
  })

  it('no zeny line when nothing was earned or spent', () => {
    const rows = awaySummaryRows({ elapsedMs: 1, parties: { p1: emptyPartySummary() } }, game(), data, placeName)
    expect([rows[0]?.zenyEarned, rows[0]?.zenySpent]).toEqual([0, 0])
  })

  it('welcomeLine: with no party and all the time covered, built from the data; otherwise the notice as it is', () => {
    const away = { awayMs: 3_600_000, coveredMs: 3_600_000, done: true }
    const state = game()
    expect(welcomeLine(away, state)).toBe('REWORDED 3600000/3600000')
    const lonely: GameState = { ...state, parties: {} }
    expect(welcomeLine(away, lonely)).toBe('You were away for 1 h 00 min.')
    // Time left uncovered: the notice says so, party or not.
    expect(welcomeLine({ ...away, coveredMs: 60_000 }, lonely)).toBe('REWORDED 60000/3600000')
    expect(welcomeLine({ ...away, coveredMs: 60_000, done: false }, state)).toBe('Working out 1 min of 1 h 00 min…')
  })

  it('welcomeLine: progress never goes backwards when awayMs grows between two reports', () => {
    const state = game()
    const first = welcomeLine({ awayMs: 3_600_000, coveredMs: 3_600_000, done: false }, state)
    const second = welcomeLine({ awayMs: 3_660_000, coveredMs: 3_600_000, done: false }, state)
    expect(first).toBe('Working out 1 h 00 min of 1 h 00 min…')
    expect(second).toBe('Working out 1 h 00 min of 1 h 01 min…')
  })

  it('an empty party name reads "Party", not blank or an id, in rows, needs and cards', () => {
    const state = game()
    const blank: GameState = { ...state, parties: { ...state.parties, p1: { ...state.parties.p1!, name: '  ', activity: { kind: 'held', reason: 'wipes' } as never, wipeStreak: 3 } } }
    expect(needsYou({ elapsedMs: 1, parties: {} }, blank, data)[0]?.text).toBe('Party is held after 3 wipes')
    const restock: GameState = { ...blank, parties: { ...blank.parties, p1: { ...blank.parties.p1!, activity: { kind: 'held', reason: 'restockFailed' } as never } } }
    expect(needsYou({ elapsedMs: 1, parties: {} }, restock, data)[0]?.text).toBe('Party could not buy its restock items')
    expect(awaySummaryRows({ elapsedMs: 1, parties: { p1: emptyPartySummary() } }, blank, data, placeName)[0]?.name).toBe('Party')
  })
})
