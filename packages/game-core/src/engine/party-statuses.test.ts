import {describe,expect,it} from 'vitest'
import {skillTest} from '../skills/testkit.ts'
import {skillHandler} from '../skills/registry.ts'
import {writeBackPlayers} from './write-back.ts'
import {advance} from './advance.ts'
import {deepFreeze} from '../fight/test-kit.ts'
import '../skills/second/lord-knight.ts'

describe('statuses between encounters',()=>{
  it('ticks Berserk between fights and produces the same result over uneven advances',()=>{
    const f=skillTest({job:'Lord_Knight'})
    skillHandler(359)!.use(f.context('LK_BERSERK'))
    writeBackPlayers(f.draft,f.enc)
    const state=f.draft.state
    state.parties.p1={id:'p1',name:'Party',members:['c1'],encounter:null,targetMap:null,town:'prontera',location:'prontera',activity:{kind:'idle'},wipeStreak:0,useKafra:true}
    state.characters.c1!.partyId='p1'
    state.parties.p1!.activity={kind:'idle'}
    const one=advance(deepFreeze(state),f.step.data,25000)
    const first=advance(state,f.step.data,7777)
    const second=advance(first.state,f.step.data,17223)
    expect(one.state).toEqual(second.state)
    expect(one.events).toEqual([...first.events,...second.events])
    expect(one.state.characters.c1!.hp).toBe(14072)
    expect(state.characters.c1!.hp).toBe(15634)
    const ended=advance(one.state,f.step.data,275000)
    expect(ended.state.characters.c1!.hp).toBeLessThanOrEqual(100)
    expect(ended.state.characters.c1!.statuses.Berserk).toBeUndefined()
    expect(ended.state.characters.c1!.statuses.Regeneration).toBeDefined()
  })
})
