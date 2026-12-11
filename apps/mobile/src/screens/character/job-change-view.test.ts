import { farmSpots, jobChangeRows, applyCommand, createNewGame, type GameState } from '@ro-idle/game-core'
import { describe, expect, it } from 'vitest'
import { difficultyOn } from '../map/map-rows.ts'
import { getGameData } from '../../data/game-data.ts'
import { itemHint, checklist, doneText, safestFirst, requirementLines, startCommand, waitingLine, waitText } from './job-change-view.ts'

const data = getGameData()
const state: GameState = applyCommand(createNewGame(1), data, { kind: 'createCharacter', name: 'Aldric', gender: 'Male', hair: { style: 1, color: 0 } }).state
const character = state.characters.c1!

describe('job change view', () => {
  it('writes waits in hours and minutes', () => {
    expect(waitText(14_400_000)).toBe('4 h')
    expect(waitText(3_600_000)).toBe('1 h')
    expect(waitText(3_659_999)).toBe('1 h')
    expect(waitText(3_660_000)).toBe('1 h 1 min')
    expect(waitText(59_999)).toBe('under 1 min')
    expect(waitText(0)).toBe('under 1 min')
    expect(waitText(1)).toBe('under 1 min')
  })

  it('lists what Archer asks for, with what the storage holds', () => {
    const stocked = { ...state, account: { ...state.account, storage: { ...state.account.storage, stacks: { 1068: 4 } } } }
    expect(requirementLines(character, 'Archer', stocked, data)).toEqual(['Job level 10, every skill point spent', '13 Barren Trunk (4/13)', 'Then wait 1 h'])
    expect(requirementLines(character, 'Novice_High', state, data)).toContain('1,285,000 zeny')
  })

  it('shows the wait while a change is under way, and nothing otherwise', () => {
    expect(waitingLine(character, 0, data)).toBeNull()
    expect(waitingLine({ ...character, jobChange: { toJob: 'Knight', readyAtMs: 7_200_000 } }, 0, data)).toBe('Becoming Knight: ready in 2 h. Away from any party until then.')
  })

  it('sends Rebirth for High Novice and startJobChange for the rest', () => {
    expect(startCommand('c1', 'Novice_High')).toEqual({ kind: 'rebirth', characterId: 'c1' })
    expect(startCommand('c1', 'Mage')).toEqual({ kind: 'startJobChange', characterId: 'c1', toJob: 'Mage' })
  })
})

describe('job change card helpers', () => {
  it('builds the checklist and the missing line', async () => {
    const { checklist, missingText, gameTimeText } = await import('./job-change-view.ts')
    const knight = { ...character, job: 'Swordman', jobLevel: 42, baseLevel: 51, skillPoints: 0 }
    const stocked = { ...state, account: { ...state.account, storage: { ...state.account.storage, stacks: { 1040: 5, 1057: 2 } } } }
    const offer = jobChangeRows(knight, data, stocked).find((o) => o.row.toJob === 'Knight')!
    const rows = checklist(knight, offer, data, stocked)
    expect(rows.find((r) => r.key === 'job')).toMatchObject({ have: '42', need: '40', ok: true })
    expect(rows.find((r) => r.key === 'item1040')).toMatchObject({ have: '5', need: '5', ok: true })
    expect(rows.find((r) => r.key === 'item1057')).toMatchObject({ have: '2', need: '5', ok: false })
    expect(missingText(offer, data)).toContain('Moth Dust ×3')
    expect(gameTimeText(14_400_000 + 120_000)).toBe('day 1, 04:02')
  })
})

describe('one job card helpers', () => {
  it('counts the checklist lines that are met', () => {
    const offer = jobChangeRows(character, data, state)[0]!
    const rows = checklist(character, offer, data, state)
    const met = rows.filter((row) => row.ok).length
    expect(doneText(rows)).toBe(`${met} of ${rows.length} done`)
    expect(doneText([{ ok: true }, { ok: false }])).toBe('1 of 2 done')
  })

  it('sorts farm spots easiest first, unknown last, ties in the old order', () => {
    const spot = (map: string, difficulty: 'easy' | 'fair' | 'hard' | 'deadly' | null) => ({ map, name: map, chance: '1%', difficulty })
    const sorted = safestFirst([spot('a', null), spot('b', 'deadly'), spot('c', 'fair'), spot('d', 'easy'), spot('e', 'fair'), spot('f', 'hard')])
    expect(sorted.map((s) => s.map)).toEqual(['d', 'c', 'e', 'f', 'b', 'a'])
  })
})

describe('itemHint farm spots, safest first from every map', () => {
  // Scell drops on many maps, mostly hard or deadly for a level 20 leader, with easy ones far down the chance order.
  const scell = data.itemByName('Scell')!.id
  const name = (map: string) => map
  const all = farmSpots(data, scell, 'prontera', Infinity)

  it('puts an easy low-chance spot before a hard high-chance one', () => {
    expect(difficultyOn(data, all[0]!.map, 20)).toBe('hard')
    const farm = itemHint(data, scell, 'prontera', name, 20).farm
    expect(farm[0]!.difficulty).toBe('easy')
    expect(farm).toHaveLength(2)
  })

  it('still shows an easy spot that ranks fifth or lower by chance', () => {
    const firstEasy = all.findIndex((spot) => difficultyOn(data, spot.map, 20) === 'easy')
    expect(firstEasy).toBeGreaterThanOrEqual(4)
    expect(itemHint(data, scell, 'prontera', name, 20).farm.map((spot) => spot.map)).toContain(all[firstEasy]!.map)
  })

  it('follows the leader level, and keeps the chance order on ties', () => {
    const low = itemHint(data, scell, 'prontera', name, 20).farm.map((spot) => spot.map)
    const high = itemHint(data, scell, 'prontera', name, 90)
    expect(high.farm.every((spot) => spot.difficulty === 'easy')).toBe(true)
    expect(high.farm.map((spot) => spot.map)).toEqual(all.slice(0, 2).map((spot) => spot.map))
    expect(low).not.toEqual(high.farm.map((spot) => spot.map))
  })
})
