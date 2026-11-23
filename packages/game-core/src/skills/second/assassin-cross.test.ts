import {describe,expect,it} from 'vitest'
import {skillTest} from '../testkit.ts'
import {skillHandler,hasSkillHandler} from '../registry.ts'
import {hasStatus} from '../../statuses/engine.ts'
import {physicalDamageByHand} from '../../combat/physical.ts'
import {hurt} from '../../fight/damage.ts'
import {createRng,type Rng} from '../../rng.ts'
import '../all.ts'

const plainTarget={level:70,hp:100000,maxHp:100000,def:0,def2:0,mdef:0,flee:0,element:'Neutral' as const,elementLevel:1,size:'Medium' as const,stats:{str:0,agi:0,vit:0,int:0,dex:0,luk:0}}
const KATAR={atk:80,level:1,type:'Katar' as const,element:'Neutral' as const,refine:0}
function fixed(skills:Record<string,number>={}){
  const f=skillTest({job:'Assassin_Cross',stats:{dex:150},skills,target:plainTarget})
  rearm(f)
  return f
}
type Fixture=ReturnType<typeof fixed>
/** Starting a status rebuilds the player from its gear: put the fixed katar back. */
function rearm(f:{player:{baseAtk:number;weapon:unknown}}){f.player.baseAtk=0;f.player.weapon={...KATAR}}
/** `int` answers its range's minimum unless `pick` gives a value for that maximum; `chance` records each rate. */
function rolls(pick:Record<number,number>={},answers:boolean[]=[]){
  const rates:number[]=[]
  const rng:Rng={next:()=>0,int:(min,max)=>pick[max] ?? min,chance:r=>{rates.push(r);return answers.shift() ?? true},state:()=>0}
  return {rng,rates}
}
function use(f:Fixture,name:string,level:number,rng?:Rng){
  if(rng!==undefined)f.step.rng=rng
  const ctx=f.context(name,level)
  skillHandler(ctx.skill.id)!.use({...ctx,rng:f.step.rng})
  return f.step.events!.filter(e=>e.kind==='skillDamage').map(e=>e.damage)
}
const rightHand=(f:Fixture)=>physicalDamageByHand(f.player,f.monster,{critical:false},createRng(1),f.step.data).right

describe('Assassin Cross reference skills',()=>{
  it('Advanced Katar Mastery 10 works as a +30% card with a katar only (battle.cpp:1055-1057)',()=>{
    const f=fixed()
    expect(rightHand(f)).toBe(80)
    f.player.skills={376:10}
    expect(rightHand(f)).toBe(104)
    f.player.weapon={...KATAR,type:'Dagger'}
    expect(rightHand(f)).toBe(Math.trunc(80*3/4))
  })
  it('Enchant Deadly Poison 5 adds 300% after masteries and Poison 25% of a plain hit (battle.cpp:3746-3764)',()=>{
    const f=fixed({ASC_EDP:5})
    use(f,'ASC_EDP',5);rearm(f)
    expect(f.player.statuses.Edp).toMatchObject({level:5,endsAtMs:60000,vals:[5,5,300]})
    expect(f.player.statuses.Watk_Element).toMatchObject({endsAtMs:60000,vals:[5,25]})
    // 80 + 240, then 25% of the plain 80 as Poison against Neutral.
    expect(rightHand(f)).toBe(340)
    expect(f.step.data.skillByName('ASC_EDP')!.requires.items).toEqual([{itemId:678,amount:1,level:null}])
  })
  it('Enchant Deadly Poison gives Deadly Poison on normal hits at (level + 1) / 2 + 2 % (skill.cpp:1397-1400)',()=>{
    const f=fixed({ASC_EDP:5})
    use(f,'ASC_EDP',5)
    const {rng,rates}=rolls();f.step.rng=rng
    hurt(f.step,f.player,f.monster,10,{sourceId:'c1',amount:10,kind:'weapon',ranged:false,skillId:null,blocked:false})
    expect(rates).toEqual([500])
    expect(hasStatus(f.monster,'Dpoison')).toBe(true)
    hurt(f.step,f.player,f.monster,10,{sourceId:'c1',amount:10,kind:'weapon',ranged:false,skillId:136,blocked:false})
    expect(rates).toEqual([500])
  })
  it('Soul Breaker 5 adds 500 + rnd 500 + 5 x level x INT to a 500% weapon part (battle.cpp:5257, 6413-6417)',()=>{
    const f=fixed();f.player.stats={...f.player.stats,int:50}
    // 80 x 500% + 500 + 123 + 1250.
    expect(use(f,'ASC_BREAKER',5,rolls({499:123}).rng)).toEqual([400+1873])
  })
  it('Soul Breaker\'s misc part lands even when the weapon part misses, and EDP does not count (IgnoreAtkCard)',()=>{
    const f=fixed({ASC_EDP:5});f.player.stats={...f.player.stats,int:50}
    f.player.statuses={Edp:{level:5,endsAtMs:60000,vals:[5,5,300]}}
    expect(use(f,'ASC_BREAKER',5,rolls({499:123}).rng)).toEqual([2273])
    f.monster.flee=10000
    expect(use(f,'ASC_BREAKER',5,rolls({499:0,99:99}).rng)).toEqual([2273,1750])
  })
  it('Meteor Assault 10 hits every enemy at 440% and rolls one of Blind, Stun or Bleeding at 55% (meteorassault.cpp:15-37)',()=>{
    const f=fixed(),m2:typeof f.monster={...f.monster,id:'m2',statuses:{}};f.enc.monsters.push(m2)
    const {rng,rates}=rolls({2:1},[false,true])
    expect(use(f,'ASC_METEORASSAULT',10,rng)).toEqual([352,352])
    expect(rates).toEqual([5500,5500])
    expect(m2.statuses.Stun).toMatchObject({endsAtMs:5000})
  })
  it('registers the kept Assassin Cross skills and leaves Create Deadly Poison out',()=>{
    const data=fixed().step.data
    for(const name of ['ASC_KATAR','ASC_EDP','ASC_BREAKER','ASC_METEORASSAULT']) expect(hasSkillHandler(data.skillByName(name)!.id),name).toBe(true)
    expect(hasSkillHandler(data.skillByName('ASC_CDP')!.id)).toBe(false)
  })
})
