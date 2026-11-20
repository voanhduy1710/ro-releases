import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { createCharacter, START_STAT_POINTS } from './create.ts'

const data = loadTestData()

describe('createCharacter', () => {
  const input = { id: 'c1', name: 'Aya', gender: 'Female' as const, hair: { style: 3, color: 2 } }

  it('makes a level 1 Novice with all stats 1, the table\'s stat points and First Aid as its only skill', () => {
    const c = createCharacter(input)
    expect(c).toMatchObject({ id: 'c1', name: 'Aya', job: 'Novice', baseLevel: 1, jobLevel: 1, baseExp: 0, jobExp: 0 })
    expect(c.stats).toEqual({ str: 1, agi: 1, vit: 1, int: 1, dex: 1, luk: 1 })
    expect(c.statPoints).toBe(48)
    expect(c.statPoints).toBe(data.statPoints.points[0])
    expect(START_STAT_POINTS).toBe(48)
    expect(c.skills).toEqual({ 142: 1 })
    expect(c.skillPoints).toBe(0)
    expect(c.hp).toBe(1)
    expect(c.sp).toBe(1)
    expect(c.partyId).toBeNull()
  })

  it('does not share the hair object with the input', () => {
    const c = createCharacter(input)
    expect(c.hair).toEqual(input.hair)
    expect(c.hair).not.toBe(input.hair)
  })

  it('is plain JSON', () => {
    const c = createCharacter(input)
    expect(JSON.parse(JSON.stringify(c))).toEqual(c)
  })
})
