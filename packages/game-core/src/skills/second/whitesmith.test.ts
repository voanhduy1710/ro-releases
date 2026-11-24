import {describe,expect,it} from 'vitest'
import {skillTest} from '../testkit.ts'
import {skillHandler,hasSkillHandler} from '../registry.ts'
import {tuning} from '../../tuning.ts'
import {createRng} from '../../rng.ts'
import '../all.ts'

type Fight=ReturnType<typeof skillTest>
function fixed(skills:Record<string,number>={}){
  const f=skillTest({job:'Whitesmith',skills,stats:{dex:150},target:{hp:1000000,maxHp:1000000,def:0,def2:0,flee:0,element:'Neutral',elementLevel:1,size:'Large'}})
  arm(f)
  return f
}
function arm(f:Fight){f.player.baseAtk=0;f.player.weapon={atk:100,level:1,type:'1hAxe',element:'Neutral',refine:0}}
function use(f:Fight,name:string,level:number){const ctx=f.context(name,level);skillHandler(ctx.skill.id)!.use(ctx);return f.step.events!.filter(e=>e.kind==='skillDamage').map(e=>e.damage)}

describe('Whitesmith reference skills',()=>{
  it('Meltdown 10: 1000 / 10000 weapon and 700 / 10000 armour break chance for 60 s',()=>{
    const f=fixed();use(f,'WS_MELTDOWN',10)
    expect(f.player.statuses.Meltdown).toMatchObject({endsAtMs:60000,vals:[1000,700]})
  })
  it('Meltdown strips a monster on a weapon hit, but never through Cart Termination',()=>{
    const f=fixed()
    f.player.statuses={...f.player.statuses,Meltdown:{level:10,endsAtMs:60000,vals:[10000,10000],sourceId:'c1',nextTickAtMs:null}}
    f.monster.hp=f.monster.maxHp=1000000;use(f,'WS_CARTTERMINATION',1)
    expect(f.monster.statuses.Stripweapon).toBeUndefined()
    expect(f.monster.statuses.Striparmor).toBeUndefined()
    f.monster.hp=f.monster.maxHp=1000000;arm(f);use(f,'MC_MAMMONITE',1)
    expect(f.monster.statuses.Stripweapon).toBeDefined()
    expect(f.monster.statuses.Striparmor).toBeDefined()
  })
  it('Cart Boost lasts 60 s',()=>{
    const f=fixed();use(f,'WS_CARTBOOST',1)
    expect(f.player.statuses.CartBoost).toMatchObject({endsAtMs:60000})
  })
  it.each([[1,533],[5,727],[10,1333]])('Cart Termination %i with a full cart: 80000 / (10 × (16 − level))% = %i',(level,expected)=>{
    expect(use(fixed(),'WS_CARTTERMINATION',level)).toEqual([expected])
  })
  it('Cart Termination with an empty cart is 100%',()=>{
    const settings=tuning as {cartAlwaysFull:boolean}
    settings.cartAlwaysFull=false
    try{expect(use(fixed(),'WS_CARTTERMINATION',10)).toEqual([100])}
    finally{settings.cartAlwaysFull=true}
  })
  it('Cart Termination 10 stuns about half the time (5 × level %)',()=>{
    let stunned=0
    for(let seed=1;seed<=300;seed++){
      const f=fixed();f.monster.stats={...f.monster.stats,vit:0,luk:0};f.monster.level=f.player.level;f.step.rng=createRng(seed)
      use(f,'WS_CARTTERMINATION',10)
      if(f.monster.statuses.Stun!==undefined)stunned++
    }
    expect(Math.abs(stunned/300-0.5)).toBeLessThan(0.08)
  })
  it('Maximum Over Thrust 5: + 100% ratio, ends Over Thrust and keeps it from starting again',()=>{
    const f=fixed();use(f,'BS_OVERTHRUST',5)
    expect(f.player.statuses.Overthrust).toBeDefined()
    use(f,'WS_OVERTHRUSTMAX',5)
    expect(f.player.statuses.Overthrust).toBeUndefined()
    expect(f.player.statuses.MaxOverThrust).toMatchObject({endsAtMs:180000,vals:[100]})
    use(f,'BS_OVERTHRUST',5)
    expect(f.player.statuses.Overthrust).toBeUndefined()
    arm(f)
    expect(use(f,'MC_MAMMONITE',1)).toEqual([250])
  })
  it('keeps the crafts unregistered (Weapon Refine is the refine command of stage 6, gear/refine.ts)',()=>{
    const f=fixed()
    for(const name of ['WS_CREATECOIN','WS_CREATENUGGET','WS_SYSTEMCREATE'])expect(hasSkillHandler(f.step.data.skillByName(name)!.id)).toBe(false)
  })
})
