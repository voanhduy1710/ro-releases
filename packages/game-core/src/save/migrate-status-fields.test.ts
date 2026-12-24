import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { applyCommand } from '../engine/commands.ts'
import { createNewGame } from '../engine/new-game.ts'
import { deepFreeze } from '../fight/test-kit.ts'
import { migrateStatusFields } from './migrate-status-fields.ts'
import { CURRENT_SAVE_VERSION } from './migrate.ts'
import { parseSave, serializeSave } from './serialize.ts'

describe('stage-5 status fields (part of the version 3 -> 4 step)', () => {
  it('fills missing fields on characters and both encounter sides without changing the version or input', () => {
    const status = {endsAtMs:5000,level:2}
    const old = deepFreeze({version:2,extra:'kept',characters:{c1:{statuses:{Blessing:status}}},parties:{p1:{encounter:{players:[{statuses:{Poison:status}}],monsters:[{statuses:{Blind:status}}]}}}})
    const migrated = migrateStatusFields(old) as typeof old
    const normalized = {...status,sourceId:null,vals:[],nextTickAtMs:null}
    expect(migrated.version).toBe(2)
    expect(migrated.extra).toBe('kept')
    expect(migrated.characters.c1.statuses.Blessing).toEqual(normalized)
    expect(migrated.parties.p1.encounter.players[0]!.statuses.Poison).toEqual(normalized)
    expect(migrated.parties.p1.encounter.monsters[0]!.statuses.Blind).toEqual(normalized)
    expect(old.characters.c1.statuses.Blessing).toEqual(status)
    expect(migrateStatusFields(migrated)).toBe(migrated)
  })
  it('preserves existing tick times, source and values, including malformed present values for validation', () => {
    const old = deepFreeze({characters:{c1:{statuses:{Poison:{endsAtMs:5000,level:2,sourceId:'m1',vals:[1,2,3,4],nextTickAtMs:1234},Blind:{endsAtMs:100,level:1,sourceId:23,vals:'bad',nextTickAtMs:-1}}}}})
    expect(migrateStatusFields(old)).toBe(old)
  })
  it.each([null,[],42,{characters:[],parties:{p1:{encounter:null}}},{characters:{c1:{statuses:null}}}])('leaves malformed containers for the shape validator: %j', (old) => {
    expect(migrateStatusFields(old)).toBe(old)
  })
  it('runs when a version 3 save loads, which then reads as the current version', () => {
    const state = applyCommand(createNewGame(1),loadTestData(),{kind:'createCharacter',name:'Old buff',gender:'Male',hair:{style:1,color:0}}).state
    state.characters.c1!.statuses={Blessing:{endsAtMs:5000,level:2}}
    const parsed=parseSave(serializeSave({...state,version:3}))
    expect('state' in parsed).toBe(true)
    if ('state' in parsed) {
      expect(parsed.state.version).toBe(CURRENT_SAVE_VERSION)
      expect(parsed.state.characters.c1!.statuses.Blessing).toEqual({endsAtMs:5000,level:2,sourceId:null,vals:[],nextTickAtMs:null})
    }
  })
  it.each([{nextTickAtMs:-1},{nextTickAtMs:0.5},{vals:[1,Infinity]},{sourceId:7}])('rejects unsafe status scheduling fields: %j', (bad) => {
    const state=applyCommand(createNewGame(1),loadTestData(),{kind:'createCharacter',name:'Bad status',gender:'Male',hair:{style:1,color:0}}).state
    state.characters.c1!.statuses={Blessing:{endsAtMs:5000,level:2,...bad} as any}
    expect(parseSave(serializeSave(state))).toMatchObject({error:'invalid'})
  })
})
