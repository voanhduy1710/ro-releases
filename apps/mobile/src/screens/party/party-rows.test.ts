import { applyCommand, createNewGame, emptyBackground, type Command, type GameState } from '@ro-idle/game-core'
import { describe, expect, it } from 'vitest'
import { getGameData } from '../../data/game-data.ts'
import { rosterFixture } from '../../store/roster-fixture.ts'
import { cancelHuntLosesFight, characterIds, fightRiskOf, sendLosesFight, fightsLostBy, holdText, lossText, partyRows, pickRows } from './party-rows.ts'

const data = getGameData()
const name = (map: string): string => `Name of ${map} (${map})`

function run(state: GameState, ...commands: Command[]): GameState {
  for (const command of commands) {
    state = rosterFixture(state, data, command)
  }
  return state
}

const make = (n: string): Command => ({ kind: 'createCharacter', name: n, gender: 'Male', hair: { style: 1, color: 0 } })

describe('partyRows (stage 4 Task 9)', () => {
  it('hides parties with no members', () => {
    const state = run(createNewGame(1), make('Ann'), { kind: 'createParty', name: 'Empty' })
    expect(partyRows(state, name).map((row) => row.partyId)).toEqual(['p1'])
  })
  it('lists every party in id order with its map as name + code, and marks a held party', () => {
    let state = run(createNewGame(1), make('Ann'), make('Bob'))
    state = run(state, { kind: 'setPartyMap', partyId: 'p1', map: 'prt_fild08' })
    const held = state.parties.p2!
    state = { ...state, parties: { ...state.parties, p2: { ...held, activity: { kind: 'held', reason: 'wipes' } } } }
    const rows = partyRows(state, name)
    expect(rows.map((row) => row.partyId)).toEqual(['p1', 'p2'])
    expect(rows[0]?.map).toBe('Name of prt_fild08 (prt_fild08)')
    expect(rows[0]?.held).toBeNull()
    expect(rows[1]?.held).toBe('wipes')
    expect(rows[1]?.activity).toBe('Held in town')
    expect(rows[0]?.expPerHour).toBeNull()
    expect(holdText('restockFailed')).toContain('restock')
  })

  it('orders ids by number and offers every character not in the party to the picker', () => {
    const state = run(createNewGame(1), ...Array.from({ length: 11 }, (_, n) => make(`C${n + 1}`)))
    expect(characterIds(state).slice(8)).toEqual(['c9', 'c10', 'c11'])
    const rows = pickRows(state, data, 'p1')
    expect(rows.map((row) => row.characterId)).not.toContain('c1')
    expect(rows).toHaveLength(10)
    expect(rows[0]?.from).toBe(state.parties.p2?.name)
  })
})

describe('fight risk of a membership change', () => {
  const base = run(createNewGame(1), make('Ann'), make('Bob'))
  const withParty = (id: 'p1' | 'p2', patch: object): GameState => ({ ...base, parties: { ...base.parties, [id]: { ...base.parties[id]!, ...patch } } })
  const fighting = (nextEncounterAtMs: number | null): object => ({ activity: { kind: 'fighting', nextEncounterAtMs }, background: emptyBackground(7), encounter: null })

  it('a watched encounter is sure, a rate fight is maybe, a search is none', () => {
    const encounter = { monsters: [] } as unknown as NonNullable<GameState['parties']['p1']>['encounter']
    expect(fightRiskOf(withParty('p1', { encounter }).parties.p1)).toBe('sure')
    expect(fightRiskOf(withParty('p1', fighting(null)).parties.p1)).toBe('maybe')
    expect(fightRiskOf(withParty('p1', fighting(5_000)).parties.p1)).toBeNull()
    expect(fightRiskOf(undefined)).toBeNull()
  })

  it('fightsLostBy lists only the party left (joining loses nothing); a same-party move loses nothing', () => {
    const state = withParty('p2', fighting(null))
    expect(fightsLostBy(state, 'c1', 'p2')).toEqual({ sure: [], maybe: [] })
    expect(fightsLostBy(state, 'c2', null)).toEqual({ sure: [], maybe: [state.parties.p2!.name] })
    expect(fightsLostBy(state, 'c2', 'p1')).toEqual({ sure: [], maybe: [state.parties.p2!.name] })
    expect(fightsLostBy(state, 'c2', 'p2')).toEqual({ sure: [], maybe: [] })
    expect(fightsLostBy(withParty('p2', fighting(5_000)), 'c1', 'p2')).toEqual({ sure: [], maybe: [] })
  })

  it('sendLosesFight: a party in a fight sent elsewhere or home loses it; a no-op or a party not in a fight loses nothing', () => {
    const none = { sure: [], maybe: [] }
    const farming = withParty('p1', { ...fighting(null), targetMap: 'prt_fild08' }).parties.p1!
    const name = farming.name
    expect(sendLosesFight(farming, 'prt_fild07')).toEqual({ sure: [], maybe: [name] })
    expect(sendLosesFight(farming, null)).toEqual({ sure: [], maybe: [name] })
    expect(sendLosesFight(farming, 'prt_fild08')).toEqual(none)
    const encounter = { monsters: [] } as unknown as NonNullable<GameState['parties']['p1']>['encounter']
    expect(sendLosesFight({ ...farming, encounter }, 'prt_fild07')).toEqual({ sure: [name], maybe: [] })
    expect(sendLosesFight({ ...farming, ...fighting(5_000) } as typeof farming, 'prt_fild07')).toEqual(none)
    expect(sendLosesFight(undefined, 'prt_fild07')).toEqual(none)
    expect(lossText(`Sending ${name} to Prontera`, sendLosesFight(farming, 'prt_fild07'))).toContain(`sending ${name} to Prontera loses it`)
    expect(lossText(`Sending ${name} to Prontera`, sendLosesFight(farming, 'prt_fild08'))).toBe('')
  })

  it('cancelHuntLosesFight: loses the fight only when the hunt moves the party back', () => {
    const farming = withParty('p1', { ...fighting(null), targetMap: 'prt_maze03', bossOrder: { key: 'prt_maze03:1039', thenMap: 'prt_fild08', auto: false } }).parties.p1!
    expect(cancelHuntLosesFight(farming)).toEqual({ sure: [], maybe: [farming.name] })
    expect(cancelHuntLosesFight({ ...farming, targetMap: 'prt_fild08' })).toEqual({ sure: [], maybe: [] })
    expect(cancelHuntLosesFight({ ...farming, bossOrder: null })).toEqual({ sure: [], maybe: [] })
  })

  it('lossText covers none, sure, maybe (is / are) and both', () => {
    const tail = 'the members still standing die, pay the death penalty and go back to town.'
    expect(lossText('Moving Ann', { sure: [], maybe: [] })).toBe('')
    expect(lossText('Moving Ann', { sure: ['A', 'B'], maybe: [] })).toBe(`Moving Ann loses the running fight of A and B: ${tail}`)
    expect(lossText('Moving Ann', { sure: [], maybe: ['A'] })).toBe(`If A is in a fight right now (it fights out of sight), moving Ann loses it: ${tail}`)
    expect(lossText('Deleting Ann', { sure: [], maybe: ['A', 'B'] })).toBe(`If A and B are in a fight right now (they fight out of sight), deleting Ann loses it: ${tail}`)
    expect(lossText('Moving Ann', { sure: ['A'], maybe: ['B'] })).toBe(
      `Moving Ann loses the running fight of A: ${tail} If B is in a fight right now (it fights out of sight), that fight is lost too.`
    )
  })
})
