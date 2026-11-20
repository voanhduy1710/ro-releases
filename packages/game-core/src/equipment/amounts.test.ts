import type { Amount } from '@ro-idle/game-data'
import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { createRng } from '../rng.ts'
import { evalAmount } from './amounts.ts'
import { dressed } from './test-kit.ts'
import { effectContext } from './worn.ts'

const data = loadTestData()
const TSURUGI = 1119
const CLAYMORE = 1163
const COTTON_SHIRT = 2301

function contextFor(gear: Parameters<typeof dressed>[1], refine = 0) {
  const { character, state } = dressed('Knight', gear, {
    baseLevel: 70,
    jobLevel: 40,
    stats: { str: 80, agi: 1, vit: 30, int: 1, dex: 20, luk: 1 },
    skills: { 5: 10 }
  })
  return { ...effectContext(character, state, data), refine }
}

const rng = () => createRng(42)
const calc = (op: Extract<Amount, { kind: 'calc' }>['op'], left: Amount, right: Amount): Amount => ({ kind: 'calc', op, left, right })

describe('evalAmount', () => {
  it('returns plain numbers as they are', () => {
    expect(evalAmount(15, contextFor({}), rng())).toBe(15)
  })

  it('reads the character: levels, base stats, learned skills', () => {
    const ctx = contextFor({})
    expect(evalAmount({ kind: 'baseLevel' }, ctx, rng())).toBe(70)
    expect(evalAmount({ kind: 'jobLevel' }, ctx, rng())).toBe(40)
    expect(evalAmount({ kind: 'baseStat', stat: 'str' }, ctx, rng())).toBe(80)
    expect(evalAmount({ kind: 'skillLevel', skillId: 5 }, ctx, rng())).toBe(10)
    expect(evalAmount({ kind: 'skillLevel', skillId: 6 }, ctx, rng())).toBe(0)
  })

  it('reads the refine level of the carrying item, or of a named place', () => {
    const ctx = contextFor({ rightHand: { item: TSURUGI, refine: 7 }, armor: { item: COTTON_SHIRT, refine: 4 } }, 9)
    expect(evalAmount({ kind: 'refine' }, ctx, rng())).toBe(9)
    expect(evalAmount({ kind: 'refine', slot: 'rightHand' }, ctx, rng())).toBe(7)
    expect(evalAmount({ kind: 'refine', slot: 'armor' }, ctx, rng())).toBe(4)
    expect(evalAmount({ kind: 'refine', slot: 'garment' }, ctx, rng())).toBe(0)
  })

  it('finds a two-handed weapon under either hand', () => {
    const ctx = contextFor({ rightHand: { item: CLAYMORE, refine: 5 } })
    expect(evalAmount({ kind: 'refine', slot: 'leftHand' }, ctx, rng())).toBe(5)
  })

  it('gives 0 for pet intimacy while there are no pets', () => {
    expect(evalAmount({ kind: 'petIntimacy' }, contextFor({}), rng())).toBe(0)
  })

  it('does integer maths, dropping the fraction toward zero', () => {
    const ctx = contextFor({})
    expect(evalAmount(calc('add', 2, 3), ctx, rng())).toBe(5)
    expect(evalAmount(calc('sub', 2, 3), ctx, rng())).toBe(-1)
    expect(evalAmount(calc('mul', 4, { kind: 'baseLevel' }), ctx, rng())).toBe(280)
    expect(evalAmount(calc('div', 7, 2), ctx, rng())).toBe(3)
    expect(evalAmount(calc('div', -7, 2), ctx, rng())).toBe(-3)
    expect(evalAmount(calc('div', 7, 0), ctx, rng())).toBe(0)
    expect(evalAmount(calc('mod', 7, 3), ctx, rng())).toBe(1)
    expect(evalAmount(calc('mod', 7, 0), ctx, rng())).toBe(0)
    expect(evalAmount(calc('min', 5, 9), ctx, rng())).toBe(5)
    expect(evalAmount(calc('max', 5, 9), ctx, rng())).toBe(9)
    expect(evalAmount(calc('pow', 2, 10), ctx, rng())).toBe(1024)
  })

  it('chooses by a condition', () => {
    const ctx = contextFor({})
    const strong: Amount = {
      kind: 'choose',
      when: { kind: 'compare', left: { kind: 'baseStat', stat: 'str' }, op: 'ge', right: 80 },
      then: 10,
      otherwise: 1
    }
    expect(evalAmount(strong, ctx, rng())).toBe(10)
    expect(evalAmount(strong, { ...ctx, character: { ...ctx.character, stats: { ...ctx.character.stats, str: 79 } } }, rng())).toBe(1)
  })

  it('rolls a random amount from the random source it is given, inside the range', () => {
    const ctx = contextFor({})
    const roll: Amount = { kind: 'random', min: 5, max: 10 }
    const rolls = Array.from({ length: 200 }, (_, seed) => evalAmount(roll, ctx, createRng(seed)))
    expect(Math.min(...rolls)).toBe(5)
    expect(Math.max(...rolls)).toBe(10)
    expect(evalAmount(roll, ctx, createRng(7))).toBe(evalAmount(roll, ctx, createRng(7)))
    expect(evalAmount({ kind: 'random', min: 3, max: 3 }, ctx, rng())).toBe(3)
  })
})
