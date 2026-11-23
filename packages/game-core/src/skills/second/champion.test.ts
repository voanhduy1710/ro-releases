import {describe,expect,it} from 'vitest'
import {skillTest} from '../testkit.ts'
import {skillHandler} from '../registry.ts'
import {skillProblem} from '../pipeline.ts'
import {skillCoverage} from '../coverage.ts'
import {tickZonesAt} from '../zones.ts'
import {hasStatus} from '../../statuses/engine.ts'
import {stepEncounter} from '../../fight/step.ts'
import {loadTestData} from '../../data/test-data.ts'
import type {Rng} from '../../rng.ts'
import '../all.ts'

const plainTarget={level:70,hp:1_000_000,maxHp:1_000_000,def:0,def2:0,mdef:0,flee:0,element:'Neutral' as const,elementLevel:1,size:'Small' as const,stats:{str:0,agi:0,vit:0,int:0,dex:0,luk:0}}
const KNUCKLE={atk:100,level:1,type:'Knuckle' as const,element:'Neutral' as const,refine:0}
/** DEX 150 with a 100 ATK level 1 knuckle: every roll of the base damage is 100 against a small target. */
function champion(skills:Record<string,number>={}){
  const f=skillTest({job:'Champion',stats:{dex:150},skills,target:plainTarget})
  rearm(f)
  f.player.sp=f.player.maxSp=100_000
  f.player.hp=f.player.maxHp=1_000_000
  return f
}
type Fixture=ReturnType<typeof champion>
function rearm(f:Fixture){f.player.baseAtk=0;f.player.weapon={...KNUCKLE}}
function scripted(answers:boolean[]=[]){
  const rates:number[]=[]
  const rng:Rng={next:()=>0,int:()=>0,chance:r=>{rates.push(r);return answers.shift() ?? true},state:()=>0}
  return {rng,rates}
}
function damages(f:Fixture){return f.step.events!.filter(e=>e.kind==='skillDamage').map(e=>e.damage)}
function use(f:Fixture,name:string,level:number){
  const ctx=f.context(name,level)
  skillHandler(ctx.skill.id)!.use({...ctx,rng:f.step.rng})
  return damages(f)
}
function problem(f:Fixture,name:string,level:number){
  const skill=f.step.data.skillByName(name)!
  return skillProblem(f.draft.state.characters.c1!,f.player,{kind:'skill',skillId:skill.id,level},f.enc,f.step.data,0)
}
const combo=(skillId:number)=>({Combo:{level:1,endsAtMs:10000,vals:[skillId]}})

describe('Champion reference skills',()=>{
  it.each([[1,300],[5,700]])('Palm Strike %i: 200 + 100 x level, landing 1000 ms + one swing later (ragingpalmstrike.cpp:18,28)',(level,expected)=>{
    const f=champion()
    use(f,'CH_PALMSTRIKE',level)
    expect(damages(f)).toEqual([])
    const landsAt=1000+f.player.attackMotionMs
    expect(f.enc.zones?.[0]).toMatchObject({skillId:370,targetId:f.monster.id,nextTickAtMs:landsAt})
    f.step.atMs=f.enc.nowMs=landsAt
    tickZonesAt(f.step)
    expect(damages(f)).toEqual([expected])
    expect(f.enc.zones).toEqual([])
  })
  it('Palm Strike needs Fury (skill data)',()=>{
    const f=champion({CH_PALMSTRIKE:5})
    expect(problem(f,'CH_PALMSTRIKE',5)).toBe('status')
    f.player.statuses={Explosionspirits:{level:5,endsAtMs:180000}}
    expect(problem(f,'CH_PALMSTRIKE',5)).toBeNull()
  })
  it.each([[1,140,2000,2550],[5,540,6000,10000]])('Tiger Fist %i: 40 + 100 x level, Ankle Snare at (1 + level) x 10%% (glacierfist.cpp:18,31)',(level,expected,rate,snare)=>{
    const f=champion(),{rng,rates}=scripted();f.step.rng=rng
    expect(use(f,'CH_TIGERFIST',level)).toEqual([expected])
    expect(rates).toEqual([rate])
    expect(f.monster.statuses.Ankle).toMatchObject({endsAtMs:snare})
  })
  it('Tiger Fist snare: base x AGI / -200 + base, at least 15 x (base level + 100), a fifth on status-immune targets (glacierfist.cpp:25-30)',()=>{
    const f=champion();f.step.rng=scripted().rng
    f.monster.stats={...f.monster.stats,agi:100}
    use(f,'CH_TIGERFIST',5)
    expect(f.monster.statuses.Ankle).toMatchObject({endsAtMs:5000})
    const boss=skillTest({job:'Champion',stats:{dex:150},target:1039});boss.step.rng=scripted().rng
    boss.monster.stats={...boss.monster.stats,agi:0};boss.monster.hp=boss.monster.maxHp=1_000_000
    skillHandler(371)!.use({...boss.context('CH_TIGERFIST',5),rng:boss.step.rng})
    expect(boss.monster.statuses.Ankle).toMatchObject({endsAtMs:15*(70+100)})
  })
  it.each([[1,500],[10,1400]])('Chain Crush %i: 400 + 100 x level (chaincrushcombo.cpp:18)',(level,expected)=>{
    expect(use(champion(),'CH_CHAINCRUSH',level)).toEqual([expected])
  })
  it('Tiger Fist follows Combo Finish or Chain Crush; Chain Crush follows Combo Finish or Tiger Fist (skill.cpp:8435-8453)',()=>{
    const f=champion({CH_TIGERFIST:5,CH_CHAINCRUSH:10});f.player.spheres=2
    for(const [state,tiger,crush] of [[272,'wrongTarget','wrongTarget'],[273,null,null],[372,null,'wrongTarget'],[371,'wrongTarget',null]] as const){
      f.player.statuses=combo(state)
      expect([problem(f,'CH_TIGERFIST',5),problem(f,'CH_CHAINCRUSH',10)]).toEqual([tiger,crush])
    }
  })
  it('Combo Finish opens Tiger Fist with a sphere, else Chain Crush with two, else Asura with four under Fury (skill.cpp:2446-2462)',()=>{
    const opens=(skills:Record<string,number>,spheres:number,fury:boolean)=>{
      const f=champion({MO_COMBOFINISH:5,...skills});f.player.spheres=spheres
      if(fury)f.player.statuses={Explosionspirits:{level:5,endsAtMs:180000}}
      use(f,'MO_COMBOFINISH',5)
      return f.player.statuses.Combo?.vals?.[0] ?? null
    }
    expect([opens({CH_TIGERFIST:1},1,false),opens({CH_TIGERFIST:1},0,false)]).toEqual([273,null])
    expect([opens({CH_CHAINCRUSH:1},2,false),opens({CH_CHAINCRUSH:1},1,false)]).toEqual([273,null])
    expect([opens({MO_EXTREMITYFIST:1},4,true),opens({MO_EXTREMITYFIST:1},3,true),opens({MO_EXTREMITYFIST:1},4,false)]).toEqual([273,null,null])
  })
  it('Chain Crush opens Asura Strike under Fury with a sphere left; Asura then takes every sphere and casts at once (skill.cpp:2469-2480)',()=>{
    const f=champion({CH_CHAINCRUSH:10,MO_EXTREMITYFIST:5})
    f.player.spheres=1;f.player.statuses={Explosionspirits:{level:5,endsAtMs:180000}}
    use(f,'CH_CHAINCRUSH',10)
    expect(f.player.statuses.Combo?.vals).toEqual([372])
    expect(problem(f,'MO_EXTREMITYFIST',5)).toBeNull()
  })
  it('Zen fills the spheres to five (zen.cpp:17-22)',()=>{
    const f=champion();f.player.spheres=1
    use(f,'CH_SOULCOLLECT',1)
    expect(f.player.spheres).toBe(5)
  })
  it('a rule list chains Triple Attack through Chain Combo, Combo Finish, Tiger Fist and Chain Crush, and back to Tiger Fist (pre-renewal)',()=>{
    const f=champion({MO_TRIPLEATTACK:10,MO_CHAINCOMBO:5,MO_COMBOFINISH:5,CH_TIGERFIST:5,CH_CHAINCRUSH:5})
    f.draft.state.characters.c1!.skillRules=[371,372,273,272].map(skillId=>({id:String(skillId),when:{kind:'always' as const},then:{kind:'skill' as const,skillId,level:5}}))
    f.player.spheres=5
    delete f.enc.engageCells
    f.enc.next={[f.player.id]:100}
    // No snare: its start would rebuild the Poring, cutting the test's HP back to its own maximum.
    const result=stepEncounter(f.enc,6000,scripted(Array(20).fill(false)).rng,f.step.data,{world:f.step.world!})
    expect(result.events.filter(e=>e.kind==='skillDamage').map(e=>e.skillId).slice(0,6)).toEqual([263,272,273,371,372,371])
    expect(result.encounter.players[0]!.spheres).toBe(0)
  })
  it('implements every Champion skill but Snap (skip list)',()=>{
    const issues=skillCoverage(loadTestData(),['Champion'],{MO_BODYRELOCATION:{}},[])
    expect(issues.filter(issue=>issue.startsWith('MO_')||issue.startsWith('CH_'))).toEqual([])
  })
})
