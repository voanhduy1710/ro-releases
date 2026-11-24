import {describe,expect,it} from 'vitest'
import {skillTest} from '../testkit.ts'
import {skillHandler,hasSkillHandler} from '../registry.ts'
import {skillCost} from '../pipeline.ts'
import {computeDerived} from '../../derive/derived.ts'
import {playerFighter} from '../../engine/fighter.ts'
import {CART_CAPACITY} from '../merchant.ts'
import '../all.ts'

function fixed(skills:Record<string,number>={}){
  const f=skillTest({job:'Blacksmith',skills,stats:{dex:150},target:{hp:100000,maxHp:100000,def:0,def2:0,flee:0,element:'Neutral',elementLevel:1,size:'Large'}})
  f.player.baseAtk=0;f.player.weapon={atk:100,level:1,type:'1hAxe',element:'Neutral',refine:0}
  return f
}
function use(f:ReturnType<typeof fixed>,name:string,level:number){const ctx=f.context(name,level);skillHandler(ctx.skill.id)!.use(ctx);return f.step.events!.filter(e=>e.kind==='skillDamage').map(e=>e.damage)}

describe('Merchant first-job leftovers',()=>{
  it.each([[1,150],[10,600]])('Mammonite %i (anchor) deals its 100 + 50 × level ratio',(level,expected)=>{
    expect(use(fixed(),'MC_MAMMONITE',level)).toEqual([expected])
  })
  it('Pushcart adds the full cart capacity (max_cart_weight 8000 × 10) to the weight limit',()=>{
    const f=skillTest({job:'Merchant',skills:{MC_PUSHCART:1}}),ch=f.draft.state.characters.c1!,state=f.draft.state,data=f.step.data
    expect(CART_CAPACITY).toBe(80000)
    expect(computeDerived(ch,state,data).weightLimit-computeDerived({...ch,skills:{}},state,data).weightLimit).toBe(80000)
  })
  it('Cart Revolution with the plan full cart is 250%, always Neutral, hits every enemy and knocks back',()=>{
    const f=fixed();f.player.weapon={...f.player.weapon,element:'Fire'};f.monster.element='Earth'
    f.enc.monsters.push({...f.monster,id:'m2'})
    expect(use(f,'MC_CARTREVOLUTION',1)).toEqual([250,250])
    expect(f.step.events!.some(e=>e.kind==='knockedBack')).toBe(true)
  })
  it('Crazy Uproar gives STR + 4 for 300 seconds',()=>{
    const f=skillTest({job:'Merchant',skills:{MC_LOUD:1}})
    const before=playerFighter(f.draft.state.characters.c1!,f.draft.state,f.step.data).stats.str
    use(f as unknown as ReturnType<typeof fixed>,'MC_LOUD',1)
    expect(f.player.statuses.Loud).toMatchObject({level:1,endsAtMs:300000})
    expect(f.player.stats.str).toBe(before+4)
  })
  it('Dubious Salesmanship takes 10% off Mammonite zeny (pre-renewal)',()=>{
    const f=fixed(),skill=f.step.data.skillByName('MC_MAMMONITE')!
    expect(skillCost(skill,10,f.player).zeny).toBe(1000)
    f.player.skills={...f.player.skills,1012:1}
    expect(skillCost(skill,10,f.player).zeny).toBe(900)
  })
  it('registers the three leftovers',()=>{for(const id of [39,153,155])expect(hasSkillHandler(id)).toBe(true)})
})
