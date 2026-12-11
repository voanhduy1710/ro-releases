import { applyCommand, createNewGame, type Party, type PartyActivity } from '@ro-idle/game-core'
import { describe, expect, it } from 'vitest'
import { getGameData } from '../../data/game-data.ts'
import { heldText, partyStateTag, placeLine, resumeText } from './home-view.ts'

const data = getGameData()
const start = applyCommand(createNewGame(1), data, { kind: 'createCharacter', name: 'Aldric', gender: 'Male', hair: { style: 1, color: 0 } }).state
const base: Party = Object.values(start.parties)[0]!
const town = base.town
const field = 'prt_fild08'
const with_ = (activity: PartyActivity, changes: Partial<Party> = {}): Party => ({ ...base, activity, ...changes })
const name = (map: string): string => `Place ${map}`

describe('partyStateTag', () => {
  it('names what the party is doing, held in red', () => {
    expect(partyStateTag(with_({ kind: 'fighting', nextEncounterAtMs: null }, { location: field }), data)).toEqual({ text: 'Fighting', tone: 'good' })
    expect(partyStateTag(with_({ kind: 'fighting', nextEncounterAtMs: 5 }, { location: field }), data)).toEqual({ text: 'Fighting', tone: 'good' })
    expect(partyStateTag(with_({ kind: 'resting', sinceMs: 0, nextTickAtMs: 1 }, { location: field }), data)).toEqual({ text: 'Resting', tone: 'info' })
    expect(partyStateTag(with_({ kind: 'travelling', route: [field], arriveAtMs: 1, to: 'map' }), data)).toEqual({ text: 'Travelling', tone: 'info' })
    expect(partyStateTag(with_({ kind: 'held', reason: 'wipes' }), data)).toEqual({ text: 'Held', tone: 'bad' })
    expect(partyStateTag(with_({ kind: 'restocking', doneAtMs: 1 }), data)).toEqual({ text: 'In town', tone: 'info' })
    expect(partyStateTag(with_({ kind: 'idle' }, { location: town }), data)).toEqual({ text: 'In town', tone: 'info' })
  })

  it('calls an idle party outside a town idle', () => {
    expect(partyStateTag(with_({ kind: 'idle' }, { location: field, town }), data)).toEqual({ text: 'Idle', tone: 'warn' })
  })
})

describe('placeLine', () => {
  it('is the place and the member count', () => {
    expect(placeLine(with_({ kind: 'fighting', nextEncounterAtMs: null }, { location: field, members: ['c1', 'c2', 'c3'] }), 0, name)).toBe(`Place ${field} · 3 members`)
    expect(placeLine(with_({ kind: 'idle' }, { location: town, members: ['c1'] }), 0, name)).toBe(`Place ${town} · 1 member`)
  })

  it('shows where a travelling party goes and the minutes left', () => {
    const going = with_({ kind: 'travelling', route: ['a', field], arriveAtMs: 150_000, to: 'map' }, { members: ['c1'] })
    expect(placeLine(going, 0, name)).toBe(`→ Place ${field} · 3 min · 1 member`)
    const home = with_({ kind: 'travelling', route: ['a'], arriveAtMs: 10_000, to: 'town' }, { members: ['c1', 'c2'] })
    expect(placeLine(home, 0, name)).toBe(`→ Place ${town} · 1 min · 2 members`)
  })
})

describe('heldText', () => {
  it('says why the party waits in a short line, and where on a second one', () => {
    expect(heldText(with_({ kind: 'held', reason: 'wipes' }, { location: town, wipeStreak: 3 }), name)).toEqual({ text: 'Held: 3 wipes in a row', detail: `Waiting in Place ${town}` })
    expect(heldText(with_({ kind: 'held', reason: 'wipes' }, { location: town, wipeStreak: 1 }), name)?.text).toBe('Held: 1 wipe')
    expect(heldText(with_({ kind: 'held', reason: 'restockFailed' }, { location: town }), name)).toEqual({ text: 'Held: restock items missing', detail: `Waiting in Place ${town}` })
    expect(heldText(with_({ kind: 'idle' }), name)).toBeNull()
  })
})

describe('resumeText', () => {
  it('says where the resumed party goes: out to its map, or staying in town', () => {
    expect(resumeText(with_({ kind: 'travelling', route: [field], arriveAtMs: 1, to: 'map' }, { targetMap: field }), name)).toBe(`${base.name} sets out for Place ${field}.`)
    expect(resumeText(with_({ kind: 'idle' }, { targetMap: null, location: town }), name)).toBe(`${base.name} is back in Place ${town}.`)
  })
  it('uses the party label when the name is empty', () => {
    expect(resumeText(with_({ kind: 'idle' }, { targetMap: null, name: '  ' }), name)).toMatch(/^Party is back in /)
  })
})
