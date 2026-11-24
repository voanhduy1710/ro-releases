import { applyCommand, createNewGame, type GameState } from '@ro-idle/game-core'
import { describe, expect, it } from 'vitest'
import { getGameData } from '../../data/game-data.ts'
import { requirementLines, startCommand, waitingLine, waitText } from './job-change-view.ts'

const data = getGameData()
const state: GameState = applyCommand(createNewGame(1), data, { kind: 'createCharacter', name: 'Aldric', gender: 'Male', hair: { style: 1, color: 0 } }).state
const character = state.characters.c1!

describe('job change view', () => {
  it('writes waits in hours and minutes', () => {
    expect(waitText(14_400_000)).toBe('4 h')
    expect(waitText(3_600_000 + 61_000)).toBe('1 h 2 min')
    expect(waitText(1)).toBe('1 min')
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
