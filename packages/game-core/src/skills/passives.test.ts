import {describe,expect,it} from 'vitest'
import {registerPassive,applyPassives,passiveMastery} from './passives.ts'
import {skillTest} from './testkit.ts'
import {hasSkillHandler} from './registry.ts'

describe('passive handler hooks',()=>{
  it('applies only learned levels and adds mastery at the existing mastery seam',()=>{
    const f=skillTest({job:'Knight',skills:{KN_SPEARMASTERY:3}}),id=f.step.data.skillByName('KN_SPEARMASTERY')!.id
    registerPassive(id,{modify(self,level){self.hit+=level},mastery:(level)=>4*level})
    const hit=f.player.hit
    applyPassives(f.player)
    expect(f.player.hit).toBe(hit+3)
    expect(passiveMastery(f.player,f.monster,'1hSpear')).toBe(12)
    expect(hasSkillHandler(id)).toBe(true)
    f.player.skills={}
    expect(passiveMastery(f.player,f.monster,'1hSpear')).toBe(0)
  })
})
