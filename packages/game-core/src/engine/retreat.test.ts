import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { deepFreeze } from '../fight/test-kit.ts'
import { applyCommand } from './commands.ts'
import { createNewGame } from './new-game.ts'
import { duel, farmAt, play } from './test-kit.ts'

describe('changing maps during a fight', () => {
  // Owner decision O2 (2026-11-30): a map change (home included) during a fight loses it, as a member leaving does.
  it.each(['prt_fild05', null])('loses the fight when leaving for %s: the member dies and the party wipes to its town', (map) => {
    const data = loadTestData()
    const fresh = play(createNewGame(7), data, { kind: 'createCharacter', name: 'Retreat', gender: 'Male', hair: { style: 1, color: 0 } })
    const located = farmAt(fresh, data, 'prt_fild08')
    const poring = data.mob(1002)!
    expect(poring.aegisName).toBe('PORING')
    const fight = duel(located, data, poring.id, 0)
    const fighter = { ...fight.encounter.players[0]!, hp: 17, sp: 1, statuses: { Blessing: { level: 1, endsAtMs: 60_000 } } }
    const before = deepFreeze({ ...located, parties: { p1: { ...located.parties.p1!, encounter: { ...fight.encounter, players: [fighter] } } } })
    const changed = applyCommand(before, data, { kind: 'setPartyMap', partyId: 'p1', map })
    expect(changed.error).toBeNull()
    expect(changed.state.parties.p1).toMatchObject({ encounter: null, targetMap: map, location: before.parties.p1!.town, wipeStreak: 1 })
    expect(changed.state.parties.p1!.activity.kind).toBe('restocking')
    expect(changed.state.characters.c1).toMatchObject({ hp: 0 })
    expect(before.characters.c1!.hp).toBeGreaterThan(17)
    expect(before.parties.p1!.encounter?.players[0]?.hp).toBe(17)
  })
})
