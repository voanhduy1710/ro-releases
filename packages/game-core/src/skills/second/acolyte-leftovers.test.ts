import {describe,expect,it} from 'vitest'
import {skillTest} from '../testkit.ts'
import {skillHandler,hasSkillHandler} from '../registry.ts'
import {tickStatusesAt,hasStatus} from '../../statuses/engine.ts'
import {zonesCovering} from '../zones.ts'
import {hurt} from '../../fight/damage.ts'
import {aimOf} from '../pipeline.ts'
import type {Rng} from '../../rng.ts'
import '../acolyte.ts'
import '../mage.ts'

const plainTarget={mobId:null,level:70,hp:100000,maxHp:100000,def:0,def2:0,mdef:0,mdef2:0,flee:0,element:'Neutral' as const,elementLevel:1,
  stats:{str:1,agi:1,vit:0,int:0,dex:1,luk:0}}
function fixed(){const f=skillTest({job:'Acolyte',target:plainTarget});f.player.matkMin=f.player.matkMax=100;return f}
function recording(answer=true){
  const rates:number[]=[]
  const rng:Rng={next:()=>0,int:min=>min,chance:r=>{rates.push(r);return answer},state:()=>0}
  return {rng,rates}
}

describe('Acolyte first-job carry-over',()=>{
  it('Ruwach reveals a hidden enemy within two cells at its 20ms check and hits it for 145% Holy magic (ruwach.cpp:27; status.cpp:15260-15270)',()=>{
    const f=fixed();f.monster.statuses={Hiding:{level:1,endsAtMs:10000}}
    skillHandler(24)!.use({...f.context('AL_RUWACH'),target:f.player})
    expect(f.player.statuses.Ruwach).toMatchObject({endsAtMs:10000})
    // Starting the status rebuilt the player; fix its MATK again.
    f.player.matkMin=f.player.matkMax=100
    f.step.atMs=20;f.enc.nowMs=20;tickStatusesAt(f.step)
    expect(hasStatus(f.monster,'Hiding')).toBe(false)
    // MATK 100 x 145 / 100, Holy on Neutral 100%.
    expect(f.step.events!.filter(e=>e.kind==='skillDamage')).toMatchObject([{skillId:24,damage:145}])
  })
  it('Ruwach neither reveals nor hits an enemy that is farther than its two-cell area, nor a visible one',()=>{
    const f=fixed();f.monster.statuses={Hiding:{level:1,endsAtMs:10000}};f.enc.engageCells=3
    skillHandler(24)!.use({...f.context('AL_RUWACH'),target:f.player})
    f.step.atMs=20;f.enc.nowMs=20;tickStatusesAt(f.step)
    expect(hasStatus(f.monster,'Hiding')).toBe(true)
    const g=fixed()
    skillHandler(24)!.use({...g.context('AL_RUWACH'),target:g.player})
    g.step.atMs=20;g.enc.nowMs=20;tickStatusesAt(g.step)
    expect(g.step.events!.some(e=>e.kind==='skillDamage')).toBe(false)
  })
  it('Pneuma covers the caster row for 10 s against ranged non-magic hits and never lands on a Safety Wall (skill.cpp:6103; battle.cpp:1475)',()=>{
    const f=fixed();f.step.world=null
    const ctx=f.context('AL_PNEUMA',1)
    expect(aimOf(ctx.skill,{kind:'skill',skillId:25,level:1})).toBe('self')
    const back={...f.player,id:'c2',attackRangeCells:9};f.enc.players.push(back)
    skillHandler(25)!.use({...ctx,target:f.player})
    expect(f.enc.zones).toMatchObject([{skillId:25,covers:'row',row:'front',side:'party',endsAtMs:10000}])
    expect(zonesCovering(f.enc,back)).toEqual([])
    expect(hurt(f.step,f.monster,f.player,100,{sourceId:'m1',amount:100,kind:'weapon',ranged:true,skillId:null,blocked:false})).toBe(0)
    expect(hurt(f.step,f.monster,f.player,100,{sourceId:'m1',amount:100,kind:'weapon',ranged:false,skillId:null,blocked:false})).toBe(100)
    expect(hurt(f.step,f.monster,f.player,100,{sourceId:'m1',amount:100,kind:'magic',ranged:true,skillId:19,blocked:false})).toBe(100)
    const g=fixed()
    skillHandler(12)!.use({...g.context('MG_SAFETYWALL',1),target:g.player})
    skillHandler(25)!.use({...g.context('AL_PNEUMA',1),target:g.player})
    expect(g.enc.zones!.map(z=>z.skillId)).toEqual([12])
  })
  it('Decrease AGI 10 rolls (50 + 30 + (70 + 1) / 5)% less 100 x MDEF and takes 12 AGI and FLEE off a Ghoul (decagi.cpp:22; status.cpp:10845-10854,9775-9778)',()=>{
    const f=skillTest({job:'Acolyte',target:1036}),{rng,rates}=recording()
    expect(f.monster.flee).toBe(60)
    f.step.rng=rng
    skillHandler(30)!.use({...f.context('AL_DECAGI',10),rng})
    // 9400 - 20 x 100 = 7400 of 10000.
    expect(rates).toEqual([7400])
    expect(f.monster.statuses.DecreaseAgi).toMatchObject({level:10,endsAtMs:130000})
    expect(f.monster.stats.agi).toBe(8)
    expect(f.monster.flee).toBe(48)
  })
  it('Decrease AGI slows an approaching melee monster by 25% of its remaining walk (status.cpp:8080-8081) and lowers a player AGI by 2 + level',()=>{
    const f=skillTest({job:'Acolyte',target:1036});f.enc.engageCells=9;f.enc.next[f.monster.id]=2000
    f.step.rng=recording().rng
    skillHandler(30)!.use({...f.context('AL_DECAGI',1),rng:f.step.rng})
    // 8 cells left x 250 ms x 25 / 100.
    expect(f.enc.next[f.monster.id]).toBe(2500)
    const g=skillTest({job:'Acolyte',stats:{agi:50}}),agi=g.player.stats.agi
    g.step.rng=recording().rng
    skillHandler(30)!.use({...g.context('AL_DECAGI',5),target:g.player,rng:g.step.rng})
    expect(g.player.stats.agi).toBe(agi-7)
  })
  it('Signum Crucis 10 lowers an Undead monster DEF by (10 + 4 x 10)% at (25 + 40 + 70 - 40)% and leaves others alone (crucis.cpp:20; status.cpp:10327-10330,10877-10880,7798-7799)',()=>{
    const f=skillTest({job:'Acolyte',target:1036}),{rng,rates}=recording()
    const poring=skillTest({job:'Acolyte'}).monster
    f.enc.monsters.push({...poring,id:'m2'})
    f.step.rng=rng
    skillHandler(32)!.use({...f.context('AL_CRUCIS',10),target:f.player,rng})
    expect(rates).toEqual([9500])
    expect(f.monster.def).toBe(3)
    expect(f.monster.statuses.SignumCrucis!.endsAtMs).toBe(Number.MAX_SAFE_INTEGER)
    expect(f.enc.monsters[1]!.statuses).toEqual({})
    expect(f.player.statuses).toEqual({})
  })
  it('the travel and crafting skills of the Acolyte tree stay unregistered (approved skip list)',()=>{
    for(const id of [26,27,31])expect(hasSkillHandler(id)).toBe(false)
  })
})
