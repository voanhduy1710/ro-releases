import { describe, expect, it } from 'vitest'
import type { Character, GameState } from '@ro-idle/game-core'
import { accountUnspent, unspentPoints } from './points-view.ts'

const one = (statPoints: number, skillPoints: number) => ({ statPoints, skillPoints }) as Character
const stateOf = (...list: Character[]) =>
  ({ characters: Object.fromEntries(list.map((c, i) => [`c${i + 1}`, c])) }) as unknown as GameState

describe('points view', () => {
  it('reads one character', () => {
    expect(unspentPoints(one(5, 2))).toEqual({ status: 5, skill: 2 })
  })
  it('sums status and skill points over every character', () => {
    expect(accountUnspent(stateOf(one(5, 2), one(0, 3), one(1, 0)))).toBe(11)
  })
  it('is 0 with no characters', () => {
    expect(accountUnspent(stateOf())).toBe(0)
  })
})
