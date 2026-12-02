import { expect, it } from 'vitest'
import { combatPower, characterPower, monsterPower, mapPower, powerColour } from './power.ts'
import { loadTestData } from './data/test-data.ts'
import { dressed } from './equipment/test-kit.ts'
import { monsterCombatant } from './combat/monster.ts'

const data = loadTestData()
it('uses the same integer formula for monsters and characters without changing state or RNG', () => {
  const { character, state } = dressed('Novice', {})
  const before = JSON.stringify(state)
  const n = characterPower(character, state, data)
  expect(Number.isInteger(n)).toBe(true)
  expect(n).toBeGreaterThan(0)
  expect(characterPower(character, state, data)).toBe(n)
  expect(JSON.stringify(state)).toBe(before)
  const mob = data.mob(1002)!
  expect(monsterPower(mob)).toBe(combatPower(monsterCombatant(mob, 'test')))
  expect(mapPower(data, 'prt_fild08')).toBeGreaterThan(0)
})
it('keeps the hint bands inclusive at the proposed boundaries', () => {
  expect([powerColour(100, 100), powerColour(75, 100), powerColour(74, 100)]).toEqual(['green', 'yellow', 'red'])
})
