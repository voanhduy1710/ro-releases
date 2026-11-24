import {describe,expect,it} from 'vitest'
import {skillTest} from '../testkit.ts'
import {skillHandler,hasSkillHandler} from '../registry.ts'
import {skillProblem} from '../pipeline.ts'
import {hasStatus} from '../../statuses/engine.ts'
import {hurt} from '../../fight/damage.ts'
import {createRng,type Rng} from '../../rng.ts'
import type {Combatant} from '../../state/types.ts'
import '../all.ts'

const plainTarget={level:70,hp:100000,maxHp:100000,def:0,def2:0,mdef:0,flee:0,element:'Neutral' as const,elementLevel:1,size:'Medium' as const,stats:{str:0,agi:0,vit:0,int:0,dex:0,luk:0}}
function fixed(skills:Record<string,number>={},target:number|Partial<Combatant>=plainTarget){
  return skillTest({job:'Stalker',stats:{dex:150},skills,target})
}
type Fixture=ReturnType<typeof fixed>
function scripted(ints:number[]=[]){
  const rng:Rng={next:()=>0,int:()=>ints.shift() ?? 0,chance:()=>true,state:()=>0}
  return rng
}
function use(f:Fixture,name:string,level:number,rng?:Rng,more:{caster?:Combatant;target?:Combatant}={}){
  if(rng!==undefined)f.step.rng=rng
  const ctx={...f.context(name,level),...more,rng:f.step.rng}
  skillHandler(ctx.skill.id)!.use(ctx)
  return f.step.events!.filter(e=>e.kind==='skillDamage').map(e=>e.damage)
}
const blow=(f:Fixture,source:Combatant,target:Combatant,amount:number)=>
  hurt(f.step,source,target,amount,{sourceId:source.id,amount,kind:'weapon',ranged:false,skillId:null,blocked:false})

describe('Stalker reference skills',()=>{
  it('Chase Walk toggles an open-ended stealth that blocks every other skill (stealth.cpp:12-24, status.cpp:2210)',()=>{
    const f=fixed({ST_CHASEWALK:5,RG_INTIMIDATE:1})
    use(f,'ST_CHASEWALK',5)
    expect(f.player.statuses.Chasewalk).toMatchObject({level:5,nextTickAtMs:10000})
    const character=f.draft.state.characters.c1!
    expect(skillProblem(character,f.player,{kind:'skill',skillId:219,level:1},f.enc,f.step.data,0,null,f.monster)).toBe('state')
    use(f,'ST_CHASEWALK',5)
    expect(hasStatus(f.player,'Chasewalk')).toBe(false)
  })
  it('Counter Instinct halves a weapon hit at 15 x level % and deals the half back, three times (battle.cpp:5176-5194)',()=>{
    const f=fixed({ST_REJECTSWORD:5})
    use(f,'ST_REJECTSWORD',5)
    expect(f.player.statuses.Rejectsword).toMatchObject({level:5,vals:[5,75,3]})
    const hp=f.player.hp,mob=f.monster.hp
    f.step.rng=scripted([75]);blow(f,f.monster,f.player,100)
    expect([hp-f.player.hp,mob-f.monster.hp]).toEqual([100,0])
    f.step.rng=scripted([74]);blow(f,f.monster,f.player,100)
    expect([hp-f.player.hp,mob-f.monster.hp]).toEqual([150,50])
    expect(f.player.statuses.Rejectsword!.vals).toEqual([5,75,2])
    f.step.rng=scripted([0,0]);blow(f,f.monster,f.player,100);blow(f,f.monster,f.player,100)
    expect(hasStatus(f.player,'Rejectsword')).toBe(false)
  })
  it('Counter Instinct leaves out players without a dagger or sword, and magic',()=>{
    const f=fixed({ST_REJECTSWORD:5})
    use(f,'ST_REJECTSWORD',5)
    const archer={...f.player,id:'c9',kind:'player' as const,weapon:{...f.player.weapon,type:'Bow' as const},statuses:{}}
    f.enc.monsters.push(archer)
    const ints=[0];f.step.rng=scripted(ints)
    blow(f,archer,f.player,100)
    hurt(f.step,f.monster,f.player,100,{sourceId:f.monster.id,amount:100,kind:'magic',ranged:false,skillId:null,blocked:false})
    expect(ints).toEqual([0])
  })
  it('Preserve keeps Plagiarism from copying (skill.cpp:2541)',()=>{
    const f=fixed({ST_PRESERVE:1,RG_PLAGIARISM:10})
    use(f,'ST_PRESERVE',1)
    expect(f.player.statuses.Preserve).toMatchObject({endsAtMs:600000})
    f.monster.hit=10000
    expect(use(f,'SM_BASH',10,createRng(5),{caster:f.monster,target:f.player})[0]).toBeGreaterThan(0)
    expect(f.draft.state.characters.c1!.copiedSkill).toBeUndefined()
  })
  it('Full Strip 5 strips every part at once at no less than 50 + 20 x level of 1000 (skill.cpp:2104-2110)',()=>{
    const f=fixed({},1023);f.player.stats={...f.player.stats,dex:1}
    // Orc Warrior DEX 34: 150 - 66 is below the floor of 150.
    use(f,'ST_FULLSTRIP',5,scripted([150]))
    expect(hasStatus(f.monster,'Stripweapon')).toBe(false)
    use(f,'ST_FULLSTRIP',5,scripted([149]))
    for(const name of ['Stripweapon','Stripshield','Striparmor','Striphelm'])
      expect(f.monster.statuses[name],name).toMatchObject({level:5,endsAtMs:135000+15000+1})
  })
  it('registers every Stalker skill kept',()=>{
    const data=fixed().step.data
    for(const name of ['ST_CHASEWALK','ST_REJECTSWORD','ST_PRESERVE','ST_FULLSTRIP']) expect(hasSkillHandler(data.skillByName(name)!.id),name).toBe(true)
  })
})
