import { applyCommand, createNewGame, emptyPartySummary, type CatchUpSummary, type GameState, type Party } from '@ro-idle/game-core'
import { describe, expect, it } from 'vitest'
import { getGameData } from '../../data/game-data.ts'
import { readableMapName } from '../../data/map-name-table.ts'
import { AWAY_TOP_DROPS, awayJobChangeLines, awaySummaryRows, topDrops } from './summary-text.ts'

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
    expect(hunters?.lines).toContain('1,234 kills · 2 town trips · 4 deaths · 3 wipes')
    expect(hunters?.lines[0]).toBe('Exp: 120,000 base / 45,000 job')
    expect(hunters?.lines.at(-1)).toBe('Hunters is held in Payon after 3 wipes.')
    expect(farmers?.flagged).toBe(false)
    expect(farmers?.lines).toEqual(['Exp: 0 base / 0 job', '0 kills · 0 town trips · 0 deaths · 0 wipes'])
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
    expect(rows[0]?.lines).toContain('Homunculus Lif: +12,345 exp (+2 levels)')
    expect(rows[1]?.homunculi).toEqual([])
    expect(rows[1]?.lines.some((line) => line.startsWith('Homunculus'))).toBe(false)
  })
})
