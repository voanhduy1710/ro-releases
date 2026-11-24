import {describe,expect,it} from 'vitest'
import {skillTest} from '../testkit.ts'
import {skillHandler} from '../registry.ts'
import {castMsOf,finishCast,skillProblem,sphereCost} from '../pipeline.ts'
import {addSphere,expireSpheres,paySpheres} from '../spheres.ts'
import {tickStatuses} from '../../fight/hooks.ts'
import {runAttackReplacements} from '../passives.ts'
import {skillCoverage} from '../coverage.ts'
import {hasStatus} from '../../statuses/engine.ts'
import {endStatuses} from '../../fight/status-changes.ts'
import {stepEncounter} from '../../fight/step.ts'
import {regenBasisPoints} from '../../rules/rest.ts'
import {loadTestData} from '../../data/test-data.ts'
import type {Rng} from '../../rng.ts'
import type {SkillContext} from '../registry.ts'
import '../all.ts'

const plainTarget={level:70,hp:1_000_000,maxHp:1_000_000,def:0,def2:0,mdef:0,flee:0,element:'Neutral' as const,elementLevel:1,size:'Small' as const,stats:{str:0,agi:0,vit:0,int:0,dex:0,luk:0}}
const KNUCKLE={atk:100,level:1,type:'Knuckle' as const,element:'Neutral' as const,refine:0}
/** DEX 150 with a 100 ATK level 1 knuckle: every roll of the base damage is 100 against a small target. */
function monk(skills:Record<string,number>={},job='Monk'){
  const f=skillTest({job,stats:{dex:150},skills,target:plainTarget})
  rearm(f)
  f.player.sp=f.player.maxSp=100_000
  f.player.hp=f.player.maxHp=1_000_000
  return f
}
type Fixture=ReturnType<typeof monk>
/** Starting a status rebuilds the player from its gear: put the fixed knuckle back. */
function rearm(f:Fixture){f.player.baseAtk=0;f.player.weapon={...KNUCKLE}}
function scripted(ints:number[]=[],answers:boolean[]=[]){
  const rates:number[]=[]
  const rng:Rng={next:()=>0,int:()=>ints.shift() ?? 0,chance:r=>{rates.push(r);return answers.shift() ?? true},state:()=>0}
  return {rng,rates}
}
function damages(f:Fixture){return f.step.events!.filter(e=>e.kind==='skillDamage').map(e=>e.damage)}
function use(f:Fixture,name:string,level:number,extra:Partial<SkillContext>={}){
  const ctx=f.context(name,level)
  skillHandler(ctx.skill.id)!.use({...ctx,rng:f.step.rng,...extra})
  return damages(f)
}
function problem(f:Fixture,name:string,level:number){
  const skill=f.step.data.skillByName(name)!
  return skillProblem(f.draft.state.characters.c1!,f.player,{kind:'skill',skillId:skill.id,level},f.enc,f.step.data,0)
}
function second(f:Fixture){const m={...f.monster,id:'m2',statuses:{}};f.enc.monsters.push(m);return m}
const skill=(f:Fixture,name:string)=>f.step.data.skillByName(name)!

describe('Monk reference skills',()=>{
  it.each([[1,120],[10,300]])('Triple Attack %i: 100 + 20 x level as 3 shown hits, (30 - level)%% of normal attacks (battle.cpp:7267-7285)',(level,expected)=>{
    const f=monk({MO_TRIPLEATTACK:level})
    f.step.rng=scripted([29-level]).rng
    expect(runAttackReplacements(f.step,f.player,f.monster)).toBe(true)
    expect(damages(f)).toEqual([expected])
    expect(f.step.events!.find(e=>e.kind==='skillDamage')).toMatchObject({skillId:263,hits:3})
    const g=monk({MO_TRIPLEATTACK:level});g.step.rng=scripted([30-level]).rng
    expect(runAttackReplacements(g.step,g.player,g.monster)).toBe(false)
  })
  it('Triple Attack opens the Chain Combo window: max(swing, 1000 - 4 AGI - 2 DEX) + 300 ms, no attack before (skill.cpp:2433-2516; status.cpp:11540)',()=>{
    const f=monk({MO_TRIPLEATTACK:10,MO_CHAINCOMBO:5})
    f.step.rng=scripted([0]).rng
    runAttackReplacements(f.step,f.player,f.monster)
    const delay=1000-(4*1+2*150),window=Math.max(f.player.attackMotionMs,delay)+300
    expect(f.player.statuses.Combo).toMatchObject({endsAtMs:window,vals:[263]})
    expect(f.player.attackReadyAtMs).toBe(window)
    expect(f.enc.next[f.player.id]).toBe(Math.max(delay,f.player.attackMotionMs+100))
    const alone=monk({MO_TRIPLEATTACK:10});alone.step.rng=scripted([0]).rng
    runAttackReplacements(alone.step,alone.player,alone.monster)
    expect(hasStatus(alone.player,'Combo')).toBe(false)
  })
  it('Chain Combo: 150 + 50 x level as 4 hits, only after Triple Attack or under Blade Stop (ragingquadrupleblow; skill.cpp:8423)',()=>{
    const f=monk({MO_CHAINCOMBO:5})
    expect(problem(f,'MO_CHAINCOMBO',5)).toBe('wrongTarget')
    f.player.statuses={Combo:{level:1,endsAtMs:1000,vals:[263]}}
    expect(problem(f,'MO_CHAINCOMBO',5)).toBeNull()
    expect(use(f,'MO_CHAINCOMBO',1)).toEqual([200])
    expect(hasStatus(f.player,'Combo')).toBe(false)
    rearm(f)
    expect(use(f,'MO_CHAINCOMBO',5)).toEqual([200,400])
  })
  it('Combo Finish: 240 + 60 x level, only right after Chain Combo, which opens it with a sphere left (ragingthrust; skill.cpp:2440,8435)',()=>{
    const f=monk({MO_CHAINCOMBO:5,MO_COMBOFINISH:5})
    f.player.statuses={Combo:{level:1,endsAtMs:1000,vals:[263]}};f.player.spheres=1
    expect(problem(f,'MO_COMBOFINISH',5)).toBe('wrongTarget')
    use(f,'MO_CHAINCOMBO',5)
    expect(f.player.statuses.Combo?.vals).toEqual([272])
    rearm(f)
    expect(use(f,'MO_COMBOFINISH',1)).toEqual([400,303])
    rearm(f);f.player.spheres=0
    expect(use(f,'MO_COMBOFINISH',5)).toEqual([400,303,540])
  })
  it('Iron Hand 10 adds 30 with a knuckle or bare fists, at the mastery step (battle.cpp:2378)',()=>{
    const f=monk({MO_IRONHAND:10})
    expect(use(f,'MO_COMBOFINISH',1)).toEqual([330])
    f.player.weapon={...KNUCKLE,type:'Dagger'}
    expect(use(f,'MO_COMBOFINISH',1).at(-1)).toBe(300)
  })
  it('held spheres add 3 damage each to other attacks (battle.cpp:3600-3635)',()=>{
    const f=monk();f.player.spheres=5
    expect(use(f,'MO_COMBOFINISH',1)).toEqual([315])
  })
  it.each([[1,140],[5,380]])('Investigate %i: 100 + 75 x level, x 2 x (DEF + VIT DEF) / 100, no sphere bonus (occultimpaction; battle.cpp:3611)',(level,expected)=>{
    const f=monk();f.monster.def=40;f.player.spheres=4
    f.player.statuses={Bladestop:{level:5,endsAtMs:10000}}
    expect(use(f,'MO_INVESTIGATE',level)).toEqual([expected])
    expect(hasStatus(f.player,'Bladestop')).toBe(false)
  })
  it('Finger Offensive: 100 + 50 x level, one hit per sphere paid plus (hits + spheres left) x 3 (throwspiritsphere; battle.cpp:3616)',()=>{
    const f=monk()
    expect(use(f,'MO_FINGEROFFENSIVE',5,{spheresPaid:5})).toEqual([5*(350+15)])
    rearm(f);f.player.spheres=2
    expect(use(f,'MO_FINGEROFFENSIVE',1,{spheresPaid:1}).at(-1)).toBe(150+9)
  })
  it('Finger Offensive pays up to its level in held spheres and casts longer for each (skill.cpp:9986; unit.cpp:2382)',()=>{
    const f=monk({MO_FINGEROFFENSIVE:5}),fo=skill(f,'MO_FINGEROFFENSIVE')
    f.player.spheres=3
    expect(sphereCost(f.player,fo,5)).toBe(3)
    expect(sphereCost(f.player,fo,2)).toBe(2)
    f.player.spheres=0
    expect(sphereCost(f.player,fo,4)).toBe(4)
    // Requirements are read at level 13 at most (skill.cpp:9757, review L12): a level past the table still costs spheres.
    expect(sphereCost(f.player,skill(f,'MO_EXTREMITYFIST'),20)).toBe(5)
    expect(problem(f,'MO_FINGEROFFENSIVE',5)).toBe('spheres')
    const slow=skillTest({job:'Monk',stats:{dex:1},skills:{MO_FINGEROFFENSIVE:5}})
    slow.player.spheres=3
    expect(castMsOf(slow.player,fo,5)).toBe(993+993*3)
  })
  it.each([[1,11200],[5,11800]])('Asura Strike %i: 800 + 10 x SP left, + 250 + 150 x level, then no SP, Fury ends (asurastrike.cpp; battle.cpp:4493)',(level,expected)=>{
    const f=monk({MO_EXTREMITYFIST:5})
    f.monster.def=99
    f.player.sp=1000
    f.player.statuses={Explosionspirits:{level:5,endsAtMs:180000},Bladestop:{level:5,endsAtMs:10000}}
    expect(use(f,'MO_EXTREMITYFIST',level)).toEqual([expected])
    expect(f.player.sp).toBe(0)
    expect(f.player.statuses.Extremityfist).toMatchObject({endsAtMs:300000})
    expect(hasStatus(f.player,'Explosionspirits')).toBe(false)
    expect(hasStatus(f.player,'Bladestop')).toBe(false)
  })
  it('Asura Strike spheres and cast: 5, one less under Blade Stop, 4 and no cast after Combo Finish, all held after Chain Crush (skill.cpp:9997; unit.cpp:2387)',()=>{
    const f=monk({MO_EXTREMITYFIST:5}),asura=skill(f,'MO_EXTREMITYFIST')
    f.player.spheres=5
    expect(sphereCost(f.player,asura,5)).toBe(5)
    expect(castMsOf(f.player,asura,5)).toBe(0)
    f.player.statuses={Bladestop:{level:5,endsAtMs:10000}}
    expect(sphereCost(f.player,asura,5)).toBe(4)
    f.player.statuses={Combo:{level:1,endsAtMs:10000,vals:[273]}}
    expect(sphereCost(f.player,asura,5)).toBe(4)
    f.player.statuses={Combo:{level:1,endsAtMs:10000,vals:[372]}};f.player.spheres=2
    expect(sphereCost(f.player,asura,5)).toBe(2)
    f.player.spheres=0
    expect(sphereCost(f.player,asura,5)).toBe(1)
    const slow=skillTest({job:'Monk',stats:{dex:1},skills:{MO_EXTREMITYFIST:5}})
    expect(castMsOf(slow.player,asura,5)).toBe(1986)
    slow.player.statuses={Combo:{level:1,endsAtMs:10000,vals:[273]}}
    expect(castMsOf(slow.player,asura,5)).toBe(0)
    slow.player.statuses={Combo:{level:1,endsAtMs:10000,vals:[263]}}
    expect(skillHandler(271)!.usableOn!(slow.player,slow.monster)).toBe(false)
  })
  it.each([[1,100],[5,200]])('Fury %i: critical + 75 + 25 x level tenths for three minutes (status.cpp:11127,7509)',(level,bonus)=>{
    const f=monk({MO_EXPLOSIONSPIRITS:5}),before=f.player.critical
    use(f,'MO_EXPLOSIONSPIRITS',level)
    expect(f.player.statuses.Explosionspirits).toMatchObject({level,endsAtMs:180000})
    expect(f.player.critical-before).toBe(bonus)
  })
  it('Steel Body: DEF and MDEF 90, slower attacks, no skills (status.cpp:7762,7932,8491)',()=>{
    const f=monk({MO_STEELBODY:5,MO_CALLSPIRITS:5}),before=f.player.attackDelayMs
    use(f,'MO_STEELBODY',2)
    expect(f.player.statuses.Steelbody).toMatchObject({endsAtMs:60000})
    expect(f.player).toMatchObject({def:90,mdef:90})
    expect(f.player.attackDelayMs).toBeGreaterThan(before)
    expect(problem(f,'MO_CALLSPIRITS',5)).toBe('state')
  })
  it('Blade Stop catches a monster\'s blow: both locked for the second duration, the attack misses; ending one ends both (battle.cpp:7243; status.cpp:13618)',()=>{
    const f=monk({MO_BLADESTOP:5})
    use(f,'MO_BLADESTOP',2)
    expect(f.player.statuses.Bladestop_Wait).toMatchObject({endsAtMs:700})
    f.enc.next={[f.monster.id]:100}
    const result=stepEncounter(f.enc,100,scripted().rng,f.step.data,{world:f.step.world!})
    const player=result.encounter.players[0]!,monster=result.encounter.monsters[0]!
    expect(result.events.find(e=>e.kind==='attack')).toMatchObject({outcome:'miss',damage:0})
    expect(player.statuses.Bladestop).toMatchObject({level:2,endsAtMs:100+30000,sourceId:monster.id})
    expect(monster.statuses.Bladestop).toMatchObject({level:5,sourceId:player.id})
    expect(hasStatus(player,'Bladestop_Wait')).toBe(false)
    endStatuses({...f.step,enc:result.encounter},player,['Bladestop'])
    expect(hasStatus(monster,'Bladestop')).toBe(false)
  })
  it('Blade Stop lets through one more skill per level from 2: Finger Offensive, Investigate, Chain Combo, Asura (status.cpp:2122-2142)',()=>{
    const f=monk({MO_FINGEROFFENSIVE:1,MO_INVESTIGATE:1,MO_CHAINCOMBO:1,MO_CALLSPIRITS:5})
    f.player.spheres=1
    f.player.statuses={Bladestop:{level:2,endsAtMs:10000}}
    expect(problem(f,'MO_FINGEROFFENSIVE',1)).toBeNull()
    expect(problem(f,'MO_INVESTIGATE',1)).toBe('state')
    f.player.statuses={Bladestop:{level:4,endsAtMs:10000}}
    expect(problem(f,'MO_CHAINCOMBO',1)).toBeNull()
    expect(problem(f,'MO_CALLSPIRITS',1)).toBe('state')
  })
  it('Dodge 10 adds 15 flee (status.cpp:4519)',()=>{
    expect(monk({MO_DODGE:10}).player.flee-monk().player.flee).toBe(15)
  })
  it('Spiritual Cadence adds its rest share to HP and SP; Fury and Asura stop a Monk\'s natural SP, not the skill\'s (status.cpp:5328,5416-5427)',()=>{
    const f=monk({MO_SPIRITSRECOVERY:5}),character=f.draft.state.characters.c1!
    expect(regenBasisPoints({...character,statuses:{}})).toEqual({hp:500,sp:500})
    expect(regenBasisPoints({...character,statuses:{Explosionspirits:{level:1,endsAtMs:1000}}})).toEqual({hp:500,sp:100})
    expect(regenBasisPoints({...character,skills:{},statuses:{Extremityfist:{level:1,endsAtMs:1000}}})).toEqual({hp:400,sp:0})
    expect(regenBasisPoints({...character,job:'Priest',skills:{},statuses:{Extremityfist:{level:1,endsAtMs:1000}}})).toEqual({hp:400,sp:400})
  })
  it('Summon Spirit Sphere adds one, failing at the level\'s number (summonspiritsphere.cpp; skill.cpp:8407)',()=>{
    const f=monk({MO_CALLSPIRITS:2});f.player.spheres=2
    expect(problem(f,'MO_CALLSPIRITS',2)).toBe('wrongTarget')
    f.player.spheres=1
    expect(problem(f,'MO_CALLSPIRITS',2)).toBeNull()
    use(f,'MO_CALLSPIRITS',2)
    expect(f.player.spheres).toBe(2)
  })
  it('Absorb Spirit Sphere: 7 SP per own sphere; 20% for 2 x a monster\'s level (absorbspiritsphere.cpp:23-39)',()=>{
    const f=monk();f.player.sp=10;f.player.spheres=3
    use(f,'MO_ABSORBSPIRITS',1,{target:f.player})
    expect(f.player).toMatchObject({sp:31,spheres:0})
    f.step.rng=scripted([19,20]).rng
    use(f,'MO_ABSORBSPIRITS',1)
    expect(f.player.sp).toBe(31+140)
    use(f,'MO_ABSORBSPIRITS',1)
    expect(f.player.sp).toBe(171)
  })
  it('Ki Translation gives a party member a sphere; with nobody to take it nothing is spent (kitranslation.cpp:16-27)',()=>{
    const f=monk();f.player.sp=100;f.player.spheres=0
    use(f,'MO_KITRANSLATION',1,{spheresPaid:1})
    expect(f.player).toMatchObject({sp:140,spheres:1})
    const ally={...f.player,id:'c2',spheres:4,statuses:{}};f.enc.players.push(ally)
    use(f,'MO_KITRANSLATION',1,{spheresPaid:1})
    expect(ally.spheres).toBe(5)
  })
  it('Ki Explosion: 300% on the target; the others are stunned at 70% (kiexplosion.cpp:35-46)',()=>{
    const f=monk(),m2=second(f),{rng,rates}=scripted()
    f.step.rng=rng
    expect(use(f,'MO_BALKYOUNG',1)).toEqual([300])
    expect(rates).toEqual([7000])
    expect(hasStatus(m2,'Stun')).toBe(true)
    expect(hasStatus(f.monster,'Stun')).toBe(false)
  })
  it('review fixes: Ki Translation refunds the SP it really cost; Finger Offensive shows the spheres paid as hits (kitranslation.cpp:16-27; skill.cpp:9986)',()=>{
    const f=monk();f.player.sp=100;f.player.spheres=0
    f.player.bonuses={untranslated:[],main:{totals:{spCostPercent:-25},keyed:{}}} as never
    use(f,'MO_KITRANSLATION',1,{spheresPaid:1})
    expect(f.player.sp).toBe(100+Math.trunc(40*75/100))
    const g=monk()
    use(g,'MO_FINGEROFFENSIVE',5,{spheresPaid:2})
    expect(g.step.events!.find(e=>e.kind==='skillDamage')).toMatchObject({hits:2})
  })
  it('a combo skill strikes the monster it was aimed at (Blade Stop lock, skill.cpp:8423-8428)',()=>{
    const f=monk({MO_CHAINCOMBO:5}),m2=second(f)
    f.player.statuses={Combo:{level:1,endsAtMs:1000,vals:[263]}}
    const ctx=f.context('MO_CHAINCOMBO',1)
    skillHandler(ctx.skill.id)!.use({...ctx,target:m2,rng:f.step.rng})
    expect(f.step.events!.find(e=>e.kind==='skillDamage')).toMatchObject({targetId:'m2',damage:200})
  })
  it('any other skill attack of the caster ends the combo window (skill_combo, skill.cpp:2410-2430)',()=>{
    const f=monk()
    f.player.statuses={Combo:{level:1,endsAtMs:1000,vals:[263]}}
    use(f,'SM_BASH',1)
    expect(hasStatus(f.player,'Combo')).toBe(false)
  })
  it('spirit spheres last the skill duration each, soonest-ending paid and replaced first (pc.cpp:863-965; skill_db Duration1 600000)',()=>{
    const f=monk({MO_CALLSPIRITS:5})
    use(f,'MO_CALLSPIRITS',5,{nowMs:1000})
    expect(f.player).toMatchObject({spheres:1,sphereEndsAtMs:[601_000]})
    tickStatuses(f.enc,600_999,{...f.step,atMs:600_999})
    expect(f.player.spheres).toBe(1)
    tickStatuses(f.enc,601_000,{...f.step,atMs:601_000})
    expect(f.player.spheres).toBe(0)
    expect(f.player.sphereEndsAtMs).toBeUndefined()
    const g=monk();g.player.spheres=2;g.player.sphereEndsAtMs=[100,200]
    addSphere(g.player,50,1000,2)
    expect(g.player).toMatchObject({spheres:2,sphereEndsAtMs:[200,1050]})
    addSphere(g.player,60,100,3)
    expect(g.player).toMatchObject({spheres:3,sphereEndsAtMs:[160,200,1050]})
    paySpheres(g.player,2)
    expect(g.player).toMatchObject({spheres:1,sphereEndsAtMs:[1050]})
    const u=monk();u.player.spheres=2
    addSphere(u.player,0,500,2) // slot 0 is untimed: it goes, the timed one is kept
    expect(u.player).toMatchObject({spheres:2,sphereEndsAtMs:[500]})
    const h=monk();h.player.spheres=3;h.player.sphereEndsAtMs=[100]
    expireSpheres(h.player,150)
    expect(h.player.spheres).toBe(2)
    expect(h.player.sphereEndsAtMs).toBeUndefined()
  })
  it('Zen makes five fresh spheres for its duration (zen.cpp:13-23)',()=>{
    const f=monk({CH_SOULCOLLECT:1},'Champion');f.player.spheres=2;f.player.sphereEndsAtMs=[10,20]
    use(f,'CH_SOULCOLLECT',1,{nowMs:0})
    expect(f.player).toMatchObject({spheres:5,sphereEndsAtMs:[600_000,600_000,600_000,600_000,600_000]})
  })
  it('an Asura Strike that fails to land still takes SP and spheres, starts Extremityfist and ends Fury (skill.cpp:5187-5196)',()=>{
    const f=monk({MO_EXTREMITYFIST:5,MO_EXPLOSIONSPIRITS:5})
    f.player.sp=500;f.player.spheres=5
    f.player.statuses={Explosionspirits:{level:5,endsAtMs:100_000}}
    f.monster.hp=0
    f.player.casting={skillId:skill(f,'MO_EXTREMITYFIST').id,level:5,targetId:f.monster.id,startedAtMs:0}
    finishCast(f.step,f.player,f.draft.state.characters.c1!)
    expect(f.step.events!.some(e=>e.kind==='castCancel')).toBe(true)
    expect(f.player).toMatchObject({sp:0,spheres:0})
    expect(hasStatus(f.player,'Extremityfist')).toBe(true)
    expect(hasStatus(f.player,'Explosionspirits')).toBe(false)
    const handler=skillHandler(skill(f,'MO_EXTREMITYFIST').id)!
    const mob={...f.monster,sp:50,spheres:5,statuses:{}}
    handler.castFailed!(f.step,mob,skill(f,'MO_EXTREMITYFIST'),5)
    expect(mob).toMatchObject({sp:50,spheres:5})
    const fog=monk({MO_EXTREMITYFIST:5});fog.player.sp=500;fog.player.spheres=5;fog.player.statuses={Fogwall:{level:1,endsAtMs:100_000}}
    handler.castFailed!(fog.step,fog.player,skill(fog,'MO_EXTREMITYFIST'),5)
    expect(fog.player).toMatchObject({sp:500,spheres:5})
  })
  it('Ki Translation: the ally gets a sphere for the skill duration; with no ally the caster keeps the paid one and its timer (kitranslation.cpp:16-27)',()=>{
    const f=monk()
    const ally={...f.player,id:'c2',spheres:0,statuses:{}};delete ally.sphereEndsAtMs;f.enc.players.push(ally)
    use(f,'MO_KITRANSLATION',1,{spheresPaid:1,nowMs:2000})
    expect(ally).toMatchObject({spheres:1,sphereEndsAtMs:[602_000]})
    const g=monk({MO_KITRANSLATION:1});g.player.spheres=1;g.player.sphereEndsAtMs=[9000]
    g.player.casting={skillId:skill(g,'MO_KITRANSLATION').id,level:1,targetId:g.player.id,startedAtMs:0}
    finishCast(g.step,g.player,g.draft.state.characters.c1!)
    expect(g.step.events!.some(e=>e.kind==='skillUsed')).toBe(true)
    expect(g.player).toMatchObject({spheres:1,sphereEndsAtMs:[9000]})
  })
  it('a rule list chains Triple Attack, Chain Combo and Combo Finish inside their windows',()=>{
    const f=monk({MO_TRIPLEATTACK:10,MO_CHAINCOMBO:5,MO_COMBOFINISH:5})
    const character=f.draft.state.characters.c1!
    character.skillRules=[
      {id:'cf',when:{kind:'always'},then:{kind:'skill',skillId:273,level:5}},
      {id:'cc',when:{kind:'always'},then:{kind:'skill',skillId:272,level:5}}
    ]
    f.player.spheres=5
    delete f.enc.engageCells
    f.enc.next={[f.player.id]:100}
    const result=stepEncounter(f.enc,3000,scripted().rng,f.step.data,{world:f.step.world!})
    const used=result.events.filter(e=>e.kind==='skillDamage').map(e=>[e.skillId,e.atMs])
    const swing=result.encounter.players[0]!.attackMotionMs,delay=1000-(4*1+2*150)
    expect(used.slice(0,3)).toEqual([[263,100],[272,100+Math.max(delay,swing+100)],[273,100+2*Math.max(delay,swing+100)]])
  })
  it('implements every Monk skill but Snap (skip list)',()=>{
    const issues=skillCoverage(loadTestData(),['Monk'],{MO_BODYRELOCATION:{}},[])
    expect(issues.filter(issue=>issue.startsWith('MO_'))).toEqual([])
  })
})
