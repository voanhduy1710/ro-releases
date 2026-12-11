import { describe, expect, it } from 'vitest'
import { createNewGame, applyCommand, type Party } from '@ro-idle/game-core'
import { getGameData } from '../../data/game-data.ts'
import { leavesTrainingGround, trainingWarning } from './go-here.ts'

const at = (location: string) => ({ location }) as Party

describe('leavesTrainingGround', () => {
  it('is true when leaving the training ground for a field', () => expect(leavesTrainingGround(at('new_1-3'), 'pay_fild03')).toBe(true))
  it('is false between training maps', () => expect(leavesTrainingGround(at('new_1-3'), 'new_1-4')).toBe(false))
  it('is false from a field', () => expect(leavesTrainingGround(at('prt_fild08'), 'pay_fild03')).toBe(false))
})

describe('trainingWarning', () => {
  const data = getGameData()
  it('says only the no-way-back sentence without a job goal', () => {
    let state = createNewGame(7)
    const made = applyCommand(state, data, { kind: 'createCharacter', name: 'Ann', gender: 'Female', hair: { style: 1, color: 0 } })
    state = made.state
    expect(trainingWarning(state, data, state.parties.p1!)).toBe('You cannot come back to the training ground.')
  })
  it('names the hand-in items that drop here for a member with a job goal', () => {
    let state = createNewGame(7)
    state = applyCommand(state, data, { kind: 'createCharacter', name: 'Ann', gender: 'Female', hair: { style: 1, color: 0 } }).state
    state = applyCommand(state, data, { kind: 'chooseJob', characterId: 'c1', toJob: 'Swordman' }).state
    const party = { ...state.parties.p1!, location: 'new_1-3' }
    expect(trainingWarning(state, data, party)).toMatch(/^You cannot come back to the training ground\. Swordman needs 20 .* — they drop here\.$/)
  })
})
