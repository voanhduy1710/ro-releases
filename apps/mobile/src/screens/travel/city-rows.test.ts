import { describe, expect, it } from 'vitest'
import { applyCommand, createNewGame, jobChangeRows, type Command, type GameState } from '@ro-idle/game-core'
import { getGameData } from '../../data/game-data.ts'
import { chanceText, checklist, itemHint, jobChoices } from '../character/job-change-view.ts'
import { cityRows, tripText } from './city-rows.ts'

const data = getGameData()
const name = (map: string): string => `<${map}>`

function play(state: GameState, ...commands: Command[]): GameState {
  for (const command of commands) {
    const result = applyCommand(state, data, command)
    if (result.error !== null) throw new Error(result.error.message)
    state = result.state
  }
  return state
}

const fresh = (): GameState => play(createNewGame(1), { kind: 'createCharacter', name: 'Ann', gender: 'Female', hair: { style: 1, color: 0 }, buildPlan: 'archer', start: 'trainingGround' })

describe('the city list (owner 2026-11-30, point 8)', () => {
  it('lists every town, reachable ones first, with maps, minutes and zeny by the travel rules', () => {
    const state = play(fresh(), { kind: 'chooseJob', characterId: 'c1', toJob: 'Archer' })
    const rows = cityRows(state, data, 'p1', name)
    expect(rows).toHaveLength(24)
    const geffen = rows.find((row) => row.town === 'geffen')!
    expect(geffen).toMatchObject({ name: '<geffen>', here: false, blocked: null })
    expect(geffen.minutes).toBe((geffen.maps ?? 0) * 2)
    expect(tripText(geffen)).toBe(`${geffen.maps} maps · ${geffen.minutes} min`)
    const louyang = rows.find((row) => row.town === 'louyang')!
    expect(louyang).toMatchObject({ maps: 1, minutes: 2, zeny: 0, blocked: null })
  })

  it('marks the town the party stays in, and one tap goes through the engine', () => {
    let state = play(fresh(), { kind: 'chooseJob', characterId: 'c1', toJob: 'Archer' })
    const payon = cityRows(state, data, 'p1', name).find((row) => row.town === 'payon')!
    expect(payon.here).toBe(true)
    expect(tripText(payon)).toBe('Here')
    state = play(state, { kind: 'sendPartyToTown', partyId: 'p1', town: 'prontera' })
    expect(state.parties.p1).toMatchObject({ town: 'prontera', activity: { kind: 'travelling', to: 'town' } })
  })
})

describe('job choice helpers (points 6 and 7)', () => {
  it('offers a Novice the six 1st jobs with the towns the owner named', () => {
    const choices = jobChoices(fresh().characters.c1!, data, (map) => map)
    expect(choices.map((choice) => [choice.toJob, choice.town])).toEqual([
      ['Swordman', 'izlude'], ['Mage', 'geffen'], ['Archer', 'payon'], ['Acolyte', 'prontera'], ['Merchant', 'alberta'], ['Thief', 'morocc']
    ])
  })

  it('lists Basic Skill 9 in a Novice checklist (F_CanChangeJob)', () => {
    const state = fresh()
    const novice = state.characters.c1!
    const offer = jobChangeRows(novice, data, state).find((one) => one.row.toJob === 'Swordman')!
    expect(checklist(novice, offer, data, state).find((row) => row.key === 'basic')).toMatchObject({ have: '0', need: '9', ok: false })
  })

  it('writes chances out of 10,000 as percent and hints farm maps and shops', () => {
    expect([chanceText(1250), chanceText(1205), chanceText(1000), chanceText(7)]).toEqual(['12.5%', '12.05%', '10%', '0.07%'])
    const jellopy = itemHint(data, data.itemByName('Jellopy')!.id, 'payon', name)
    expect(jellopy.farm.length).toBe(2)
    const potion = itemHint(data, data.itemByName('Red_Potion')!.id, 'payon', name)
    expect(potion.shops).toContain('<prontera>')
  })
})
