import {describe,expect,it} from 'vitest'
import {ratioSkill,statusSkill,groundDamageSkill,trapSkill,miscDamage,supportSkill,songSkill} from './generic.ts'
import {skillTest} from './testkit.ts'
import {skillHandler} from './registry.ts'
import {registerStatus} from '../statuses/registry.ts'
import {tickZonesAt} from './zones.ts'
import {stopPerformance} from './performance.ts'

describe('generic skill families',()=>{
  it('songs exclude the performer and linger twenty seconds after performance stops',()=>{
    const f=skillTest({job:'Bard'}),ctx=f.context('BA_POEMBRAGI',1)
    f.player.weapon={...f.player.weapon,type:'Musical'}
    const other={...f.player,id:'c2',statuses:{}}
    f.enc.players.push(other)
    registerStatus('Poembragi',{})
    songSkill(ctx.skill.id,{side:'party',status:'Poembragi',vals:()=>[3,5]})
    skillHandler(ctx.skill.id)!.use(ctx)
    expect(f.player.statuses.Poembragi).toBeUndefined()
    expect(other.statuses).toMatchObject({Poembragi:{vals:[3,5]}})
    f.step.atMs=5000;f.enc.nowMs=5000
    stopPerformance(f.step,f.player)
    expect(other.statuses).toMatchObject({Poembragi:{endsAtMs:25000}})
    expect(f.enc.zones).toEqual([])
  })
  it('Spear Boomerang level 5 uses 350 percent (spearboomerang.cpp:10), fixed damage 350',()=>{
    const f=skillTest({job:'Knight',stats:{str:1,dex:150},target:{def:0,def2:0,flee:0,element:'Neutral',size:'Large',hp:10000,maxHp:10000}})
    f.player.baseAtk=0;f.player.weapon={atk:100,level:1,refine:0,type:'1hSpear',element:'Neutral'}
    const ctx=f.context('KN_SPEARBOOMERANG',5)
    ratioSkill(ctx.skill.id,{ratio:level=>100+50*level})
    skillHandler(ctx.skill.id)!.use(ctx)
    expect(f.step.events!.find(e=>e.kind==='skillDamage')).toMatchObject({damage:350})
  })
  it('Two-Hand Quicken uses the imported 300-second duration at level 10',()=>{
    const f=skillTest({job:'Knight'}),ctx=f.context('KN_TWOHANDQUICKEN',10)
    registerStatus(ctx.skill.status!,{})
    statusSkill(ctx.skill.id)
    skillHandler(ctx.skill.id)!.use(ctx)
    expect(Object.values(f.player.statuses)[0]).toMatchObject({level:10,endsAtMs:300000})
  })
  it('a ground skill ticks on the imported interval without multiplying its full hit count each tick',()=>{
    const f=skillTest({job:'Wizard',target:{mdef:0,mdef2:0,hp:10000,maxHp:10000,element:'Neutral'}})
    f.player.matkMin=f.player.matkMax=100
    const ctx=f.context('WZ_STORMGUST',1)
    groundDamageSkill(ctx.skill.id,{ratio:()=>140})
    skillHandler(ctx.skill.id)!.use(ctx)
    // First pass of the 100 ms unit timer, then every 450 ms (skill.cpp:55, 6766-6771): 100 .. 4150, ten pulses.
    expect(f.enc.zones![0]).toMatchObject({nextTickAtMs:100,endsAtMs:4600})
    for(let at=100;at<=4150;at+=450){f.step.atMs=at;f.enc.nowMs=at;tickZonesAt(f.step)}
    const hits=f.step.events!.filter(e=>e.kind==='skillDamage')
    expect(hits).toHaveLength(10)
    expect(hits.map(e=>e.damage)).toEqual(Array(10).fill(140))
  })
  it('a fixed trap detonates once after the one-second plan arm delay',()=>{
    const f=skillTest({job:'Hunter',target:{hp:10000,maxHp:10000,element:'Neutral'}}),ctx=f.context('HT_LANDMINE',1)
    trapSkill(ctx.skill.id,{damage:()=>123,area:false})
    skillHandler(ctx.skill.id)!.use(ctx)
    expect(f.monster.hp).toBe(10000)
    f.step.atMs=1000;f.enc.nowMs=1000;tickZonesAt(f.step);tickZonesAt(f.step)
    expect(f.monster.hp).toBe(9877)
    expect(f.enc.zones).toEqual([])
  })
  it('misc damage bypasses defense, applies element after gear, and respects IgnoreElement',()=>{
    const f=skillTest({job:'Hunter',target:{def:100,mdef:100,def2:1000,mdef2:1000,hp:10000,maxHp:10000,element:'Fire',elementLevel:1}})
    const ctx=f.context('HT_LANDMINE')
    // Earth vs Fire 1 is 50%; the reference floors 123 * 50 / 100 to 61.
    expect(miscDamage(ctx,f.monster,123,{element:'Earth',ignoreFlee:true})).toBe(61)
  })
  it('misc damage always hits a frozen target, without rolling Flee (battle.cpp:6602, review M3)',()=>{
    const f=skillTest({job:'Hunter',target:{flee:10000,hp:10000,maxHp:10000,element:'Neutral',elementLevel:1}})
    const ctx={...f.context('HT_SHOCKWAVE'),rng:{...f.step.rng,int:(_min:number,max:number)=>max}}
    expect(miscDamage(ctx,f.monster,100,{element:'Neutral'})).toBe(0)
    f.monster.statuses={Freeze:{level:1,endsAtMs:10000}}
    expect(miscDamage(ctx,f.monster,100,{element:'Neutral'})).toBe(100)
  })
  it('conditional support skips ineligible targets before rolling status chance',()=>{
    const f=skillTest({job:'Sage'}),ctx=f.context('SA_FLAMELAUNCHER',1)
    registerStatus(ctx.skill.status!,{})
    supportSkill(ctx.skill.id,{status:ctx.skill.status!,canTarget:()=>false})
    skillHandler(ctx.skill.id)!.use(ctx)
    expect(f.monster.statuses).toEqual({})
  })
})
