import {describe,expect,it} from 'vitest'
import {skillTest} from '../testkit.ts'
import {skillHandler,hasSkillHandler} from '../registry.ts'
import {stopPerformance} from '../performance.ts'
import {skillCost} from '../pipeline.ts'
import {pickTarget} from '../../fight/targeting.ts'
import {distanceCells} from '../../fight/approach.ts'
import {hurt} from '../../fight/damage.ts'
import {troupe} from './performer-test-kit.ts'
import {tryMonsterLines} from '../monster-ai.ts'
import '../all.ts'

const ROPE=1950
const DANCER={str:1,agi:50,vit:40,int:50,dex:55,luk:39} // Dancer job level 1 adds LUK +1
function stage(lesson=0){
  const f=troupe([{job:'Dancer',female:true,stats:DANCER,weapon:ROPE,skills:lesson>0?{DC_DANCINGLESSON:lesson}:{}},{job:'Knight'}])
  f.monster.hp=f.monster.maxHp=100000
  return {...f,dancer:f.players[0]!,ally:f.players[1]!}
}
function dance(f:ReturnType<typeof stage>,name:string,level:number){const ctx=f.context(f.dancer,name,level,f.dancer);skillHandler(ctx.skill.id)!.use(ctx)}

describe('Dancer reference skills',()=>{
  it('the fixture Dancer has the stats the expected numbers use',()=>{
    expect(stage().dancer.stats).toMatchObject({...DANCER,luk:40})
  })
  function fixed(lesson=0){
    const f=skillTest({job:'Dancer',stats:{dex:150},skills:lesson>0?{DC_DANCINGLESSON:lesson}:{},target:{hp:100000,maxHp:100000,def:0,def2:0,flee:0,element:'Neutral',size:'Medium'}})
    f.player.baseAtk=0;f.player.arrowAtk=0;f.player.weapon={atk:100,level:1,type:'Whip',element:'Neutral',refine:0}
    return f
  }
  it.each([[1,0,100],[5,0,260],[1,10,130]])('Throw Arrow %i with Dancing Lessons %i deals %i (slingingarrow.cpp:15; battle.cpp:2385-2388)',(level,lesson,damage)=>{
    const f=fixed(lesson),ctx=f.context('DC_THROWARROW',level);skillHandler(ctx.skill.id)!.use(ctx)
    expect(f.step.events!.find(e=>e.kind==='skillDamage')).toMatchObject({damage})
  })
  it.each([[1,730,3000],[5,1220,5000]])('Scream %i stuns the party at %i and enemies at %i per 10000 after 3 s (dazzler.cpp:11-20)',(level,partyRate,enemyRate)=>{
    const f=stage();f.monster.level=70;f.monster.stats={...f.monster.stats,vit:0,luk:0}
    const rates:number[]=[];f.step.rng={...f.step.rng,chance:rate=>{rates.push(rate);return true}}
    dance(f,'DC_SCREAM',level)
    f.at(2900);expect(rates).toEqual([])
    f.at(3000)
    expect(rates).toEqual([partyRate,enemyRate])
    // Stun: duration minus VIT% and LUK x 10 ms (status.cpp:9620-9972); the Knight has VIT 2 (job bonus) and LUK 1.
    expect(f.ally.statuses.Stun!.endsAtMs).toBe(3000+4890)
    expect(f.monster.statuses.Stun!.endsAtMs).toBe(3000+5000)
    expect(f.dancer.statuses.Stun).toBeUndefined()
  })
  it('Humming 10 with Lessons 10 adds Hit 1 + 20 + 5 + 10 to the party (skill.cpp:5914-5918)',()=>{
    const f=stage(10),hit=f.ally.hit;dance(f,'DC_HUMMING',10)
    expect(f.ally.statuses.Humming!.vals).toEqual([36])
    expect(f.ally.hit).toBe(hit+36)
    expect(f.dancer.statuses.Humming).toBeUndefined()
  })
  it('Please Don\'t Forget Me 10 with Lessons 10 slows an approaching monster by 50 percent and ends with the dance (skill.cpp:5928-5945)',()=>{
    const f=stage(10);f.monster.mobId=1063;f.enc.engageCells=15;f.enc.next[f.monster.id]=3000
    const cells=Math.max(0,distanceCells(f.enc,f.monster,0,f.data)-f.monster.attackRangeCells),walk=f.data.mob(1063)!.walkSpeed
    dance(f,'DC_DONTFORGETME',10)
    expect(f.monster.statuses.Dontforgetme!.vals).toEqual([500,50])
    expect(cells).toBeGreaterThan(0)
    expect(f.enc.next[f.monster.id]).toBe(3000+Math.trunc(cells*walk*50/100))
    expect(f.ally.statuses.Dontforgetme).toBeUndefined()
    f.at(1000);stopPerformance(f.step,f.dancer)
    // Non-players keep no lingering song (skill.cpp:7770-7772).
    expect(f.monster.statuses.Dontforgetme).toBeUndefined()
  })
  it('Fortune\'s Kiss 10 with Lessons 10 adds critical (10 + 10 + 4) x 10 + 50 tenths (skill.cpp:5960-5965)',()=>{
    const f=stage(10),critical=f.ally.critical;dance(f,'DC_FORTUNEKISS',10)
    expect(f.ally.statuses.Fortune!.vals).toEqual([290])
    expect(f.ally.critical).toBe(critical+290)
  })
  it('Service for You 10 with Lessons 10 gives max SP +35% and SP cost -60% (skill.cpp:5946-5953)',()=>{
    const f=stage(10),maxSp=f.ally.maxSp,bash=f.data.skillByName('SM_BASH')!,cost=skillCost(bash,10,f.ally).sp
    dance(f,'DC_SERVICEFORYOU',10)
    expect(f.ally.statuses.Service4u!.vals).toEqual([35,60])
    expect(f.ally.maxSp).toBe(maxSp+Math.trunc(maxSp*35/100))
    expect(skillCost(bash,10,f.ally).sp).toBe(Math.trunc(cost*40/100))
  })
  it('Wink of Charm charms a monster at (level difference + 40)%; it stops attacking the Dancer until damaged (winkofcharm.cpp:22-27)',()=>{
    const f=stage();f.monster.level=60
    const rates:number[]=[];f.step.rng={...f.step.rng,chance:rate=>{rates.push(rate);return true}}
    expect(pickTarget(f.enc,f.monster,f.data)).toBe(f.dancer)
    const ctx=f.context(f.dancer,'DC_WINKCHARM',1);skillHandler(ctx.skill.id)!.use(ctx)
    expect(rates).toEqual([5000])
    expect(f.monster.statuses.Winkcharm!.endsAtMs).toBe(10000)
    expect(pickTarget(f.enc,f.monster,f.data)).toBe(f.ally)
    expect(skillHandler(ctx.skill.id)!.usableOn!(f.dancer,f.ally)).toBe(false)
    expect(pickTarget(f.enc,f.monster,f.data,true)).toBe(f.dancer) // unit_can_attack checks direct attacks only
    hurt(f.step,f.ally,f.monster,10)
    expect(f.monster.statuses.Winkcharm).toBeUndefined()
  })
  it('a charmed monster still casts its skill lines at the Dancer: only its attacks are held back (unit.cpp:2932, 3227, 3394)',()=>{
    const f=stage();f.monster.level=1
    f.step.rng={...f.step.rng,chance:()=>true}
    const ctx=f.context(f.dancer,'DC_WINKCHARM',1);skillHandler(ctx.skill.id)!.use(ctx)
    expect(f.monster.statuses.Winkcharm).toBeDefined()
    f.step.events=[]
    expect(tryMonsterLines(f.step,f.monster,[{skillId:186,level:1,state:'any' as const,rate:10000,castTime:0,delay:0,interruptible:true,target:{kind:'target' as const},condition:{kind:'always' as const},params:[]}],null)).toBe(true)
    expect(f.step.events.find(e=>e.kind==='skillUsed')).toMatchObject({sourceId:f.monster.id,targetId:f.dancer.id})
  })
  it('Wink of Charm is never aimed at a boss-class monster (unit.cpp:2248-2253)',()=>{
    const f=stage(),wink=f.data.skillByName('DC_WINKCHARM')!.id
    expect(skillHandler(wink)!.usableOn!(f.dancer,f.monster)).toBe(true)
    f.monster.monsterClass='Boss'
    expect(skillHandler(wink)!.usableOn!(f.dancer,f.monster)).toBe(false)
  })
  it('leaves Ugly Dance unregistered: it only drains SP, which monsters never use',()=>{
    expect(hasSkillHandler(325)).toBe(false)
  })
})
