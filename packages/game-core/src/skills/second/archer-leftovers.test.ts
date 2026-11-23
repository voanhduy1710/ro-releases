import {describe,expect,it} from 'vitest'
import {skillTest} from '../testkit.ts'
import {skillHandler,hasSkillHandler} from '../registry.ts'
import '../archer.ts'

describe('Archer first-job carry-over',()=>{
  it('Charge Arrow deals 150% and knocks a melee monster back its six data cells (chargearrow.cpp:12)',()=>{
    const f=skillTest({job:'Archer',stats:{dex:150},target:{hp:100000,maxHp:100000,def:0,def2:0,flee:0,element:'Neutral',size:'Medium'}})
    f.player.baseAtk=0;f.player.weapon={atk:100,level:1,type:'Bow',element:'Neutral',refine:0}
    f.enc.next[f.monster.id]=3000
    skillHandler(148)!.use(f.context('AC_CHARGEARROW',1))
    expect(f.step.events!.find(e=>e.kind==='skillDamage')).toMatchObject({damage:150})
    // Poring walks 400 ms a cell: six cells back.
    expect(f.step.events!.find(e=>e.kind==='knockedBack')).toMatchObject({cells:6,delayMs:2400})
    expect(f.enc.next[f.monster.id]).toBe(5400)
  })
  it('Arrow Crafting stays unregistered (its only role is the Task 15 arrow unlock)',()=>{
    expect(hasSkillHandler(147)).toBe(false)
  })
})
