import {describe,expect,it} from 'vitest'
import {skillTest} from '../testkit.ts'
import {skillHandler,hasSkillHandler} from '../registry.ts'
import {computeDerived} from '../../derive/derived.ts'
import {playerFighter} from '../../engine/fighter.ts'
import {stepEncounter} from '../../fight/step.ts'
import {createRng} from '../../rng.ts'
import './knight.ts'

function fixed(){
  const f=skillTest({job:'Knight',stats:{dex:150},target:{hp:100000,maxHp:100000,def:0,def2:0,flee:0,element:'Neutral',size:'Large'}})
  f.player.baseAtk=0;f.player.weapon={atk:100,level:1,type:'1hSpear',element:'Neutral',refine:0}
  return f
}
function damage(name:string,level:number){const f=fixed(),ctx=f.context(name,level);skillHandler(ctx.skill.id)!.use(ctx);return f.step.events!.filter(e=>e.kind==='skillDamage').map(e=>e.damage)}
describe('Knight reference skills',()=>{
  it.each([[1,330],[10,600]])('Pierce %i applies its ratio to three hits on Large targets', (level,expected)=>{
    expect(damage('KN_PIERCE',level)).toEqual([expected])
  })
  it.each([['Small',1,82],['Medium',2,164],['Large',3,330]] as const)('Pierce uses %s target size for its %i hits', (size,hits,expected)=>{
    const f=fixed();f.monster.size=size
    const ctx=f.context('KN_PIERCE',1);skillHandler(ctx.skill.id)!.use(ctx)
    expect(f.step.events!.find(e=>e.kind==='skillDamage')).toMatchObject({damage:expected,hits})
  })
  it.each([[1,120],[4,270],[7,420],[10,562]])('Brandish Spear %i uses the inner-area integer ratio', (level,expected)=>{
    expect(damage('KN_BRANDISHSPEAR',level)).toEqual([expected])
  })
  it.each([[1,120],[10,300]])('Spear Stab %i hits every enemy and knocks melee back', (level,expected)=>{
    const f=fixed();f.enc.monsters.push({...f.monster,id:'m2'})
    const ctx=f.context('KN_SPEARSTAB',level);skillHandler(ctx.skill.id)!.use(ctx)
    expect(f.step.events!.filter(e=>e.kind==='skillDamage').map(e=>e.damage)).toEqual([expected,expected])
    expect(f.step.events!.some(e=>e.kind==='knockedBack')).toBe(true)
  })
  it.each([[1,150],[5,350]])('Spear Boomerang %i damage', (level,expected)=>{expect(damage('KN_SPEARBOOMERANG',level)).toEqual([expected])})
  it('Bowling Bash hits once against one enemy, twice against two (plan default)',()=>{
    expect(damage('KN_BOWLINGBASH',10)).toEqual([500])
    const f=fixed();f.enc.monsters.push({...f.monster,id:'m2'})
    const ctx=f.context('KN_BOWLINGBASH',10);skillHandler(ctx.skill.id)!.use(ctx)
    expect(f.step.events!.filter(e=>e.kind==='skillDamage').map(e=>e.damage)).toEqual([500,500,500,500])
  })
  it('Charge Attack uses 14 cells at opening (500%) and one cell thereafter (100%)',()=>{
    const f=fixed(),ctx=f.context('KN_CHARGEATK')
    skillHandler(ctx.skill.id)!.use(ctx)
    f.player.attackReadyAtMs=1000
    f.step.atMs=1000;f.enc.nowMs=1000
    skillHandler(ctx.skill.id)!.use(f.context('KN_CHARGEATK'))
    expect(f.step.events!.filter(e=>e.kind==='skillDamage').map(e=>e.damage)).toEqual([500,100])
  })
  it('Spear Mastery adds 4 per level unmounted and 5 mounted after defense',()=>{
    const f=fixed(),id=f.step.data.skillByName('KN_SPEARMASTERY')!.id,riding=f.step.data.skillByName('KN_RIDING')!.id
    f.player.skills={[id]:10}
    let ctx=f.context('KN_SPEARBOOMERANG',1);skillHandler(ctx.skill.id)!.use(ctx)
    f.player.skills={[id]:10,[riding]:1}
    ctx=f.context('KN_SPEARBOOMERANG',1);skillHandler(ctx.skill.id)!.use(ctx)
    expect(f.step.events!.filter(e=>e.kind==='skillDamage').map(e=>e.damage)).toEqual([190,200])
  })
  it('Riding grants 10000 capacity; Cavalier Mastery 5 removes the 500 ASPD rate penalty',()=>{
    const f=skillTest({job:'Knight',skills:{KN_RIDING:1}}),ch=f.draft.state.characters.c1!,state=f.draft.state,data=f.step.data
    const riding=data.skillByName('KN_RIDING')!.id,cavalier=data.skillByName('KN_CAVALIERMASTERY')!.id
    const mounted=computeDerived(ch,state,data),plain=computeDerived({...ch,skills:{}},state,data)
    expect(mounted.weightLimit-plain.weightLimit).toBe(10000)
    expect(mounted.attackMotionMs).toBeGreaterThan(plain.attackMotionMs)
    const trained=computeDerived({...ch,skills:{[riding]:1,[cavalier]:5}},state,data)
    expect(trained.attackMotionMs).toBe(plain.attackMotionMs)
  })
  it('Two-Hand Quicken subtracts 300 from ASPD rate and lasts 300 seconds at level 10',()=>{
    const f=skillTest({job:'Knight'}),ctx=f.context('KN_TWOHANDQUICKEN',10)
    const before=playerFighter(f.draft.state.characters.c1!,f.draft.state,f.step.data)
    skillHandler(ctx.skill.id)!.use(ctx)
    expect(f.player.statuses.TwoHandQuicken).toMatchObject({level:10,endsAtMs:300000})
    expect(f.player.attackMotionMs).toBe(Math.max(100,Math.trunc(before.attackMotionMs*0.7)))
  })
  it('Auto Counter blocks the next normal attack and retaliates with a guaranteed critical',()=>{
    const f=fixed(),ctx=f.context('KN_AUTOCOUNTER',5)
    f.step.world=null
    skillHandler(ctx.skill.id)!.use(ctx)
    const hp=f.player.hp
    f.enc.next={[f.monster.id]:100};f.monster.hit=10000
    const result=stepEncounter(f.enc,100,createRng(7),f.step.data)
    expect(result.encounter.players[0]!.hp).toBe(hp)
    expect(result.encounter.players[0]!.statuses.AutoCounter).toBeUndefined()
    expect(result.events.find(e=>e.kind==='skillDamage')).toMatchObject({skillId:61,damage:100})
  })
  it('a mounted spear uses the Large size modifier against Medium enemies (status.cpp:4237-4244)',()=>{
    const f=fixed();f.monster.size='Medium';f.player.skills={63:1}
    const ctx=f.context('KN_SPEARBOOMERANG',1);skillHandler(ctx.skill.id)!.use(ctx)
    expect(f.step.events!.find(e=>e.kind==='skillDamage')).toMatchObject({damage:150})
  })
  it('keeps Soul Link-only One-Hand Quicken unregistered',()=>{expect(hasSkillHandler(495)).toBe(false)})
})
