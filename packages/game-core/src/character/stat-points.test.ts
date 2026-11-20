import { describe, expect, it } from 'vitest'
import { createCharacter } from './create.ts'
import { isRuleError } from './rule-error.ts'
import { raiseStat, statRaiseCost } from './stat-points.ts'

const base = createCharacter({ id: 'c1', name: 'Aya', gender: 'Female', hair: { style: 1, color: 1 } })

describe('statRaiseCost', () => {
  it('follows 1 + (current + 9) / 10 with integer division', () => {
    expect(statRaiseCost(1)).toBe(2)
    expect(statRaiseCost(10)).toBe(2)
    expect(statRaiseCost(11)).toBe(3)
    expect(statRaiseCost(98)).toBe(11)
  })
})

describe('raiseStat', () => {
  it('raises the stat by one, pays the cost and leaves the input alone', () => {
    const result = raiseStat(base, 'str')
    expect(isRuleError(result)).toBe(false)
    if (isRuleError(result)) return
    expect(result.stats.str).toBe(2)
    expect(result.statPoints).toBe(46)
    expect(base.stats.str).toBe(1)
    expect(base.statPoints).toBe(48)
  })

  it('is refused with too few points', () => {
    const result = raiseStat({ ...base, statPoints: 1 }, 'agi')
    expect(result).toMatchObject({ kind: 'not-enough-points' })
  })

  it('cannot take a stat past 99', () => {
    const at98 = { ...base, stats: { ...base.stats, luk: 98 }, statPoints: 500 }
    const at99 = raiseStat(at98, 'luk')
    expect(isRuleError(at99)).toBe(false)
    if (isRuleError(at99)) return
    expect(at99.stats.luk).toBe(99)
    expect(at99.statPoints).toBe(500 - 11)
    expect(raiseStat(at99, 'luk')).toMatchObject({ kind: 'stat-at-max' })
  })
})
