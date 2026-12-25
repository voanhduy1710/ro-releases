import {describe,expect,it} from 'vitest'
import {skillTest} from '../testkit.ts'
import {skillHandler,hasSkillHandler} from '../registry.ts'
import {skillProblem} from '../pipeline.ts'
import {hasStatus} from '../../statuses/engine.ts'
import type {Rng} from '../../rng.ts'
import '../thief.ts'

const plainTarget={level:70,hp:100000,maxHp:100000,def:0,def2:0,mdef:0,flee:0,element:'Neutral' as const,elementLevel:1,size:'Small' as const,stats:{str:0,agi:0,vit:0,int:0,dex:0,luk:0}}
function fixed(skills:Record<string,number>={}){
  const f=skillTest({job:'Thief',stats:{dex:150},skills,target:plainTarget})
  f.player.baseAtk=0;f.player.weapon={atk:100,level:1,type:'Dagger',element:'Neutral',refine:0}
  return f
}
/** Every roll returns `ints` in turn (then 0); `chance` records each rate and answers from `answers`. */
function scripted(ints:number[]=[],answers:boolean[]=[]){
  const rates:number[]=[]
  const rng:Rng={next:()=>0,int:()=>ints.shift() ?? 0,chance:r=>{rates.push(r);return answers.shift() ?? true},state:()=>0}
  return {rng,rates}
}
function use(f:ReturnType<typeof fixed>,name:string,level:number,rng?:Rng){
  const ctx=f.context(name,level)
  if(rng!==undefined)f.step.rng=rng
  skillHandler(ctx.skill.id)!.use({...ctx,rng:f.step.rng})
  return f.step.events!.filter(e=>e.kind==='skillDamage').map(e=>e.damage)
}

describe('Thief first-job carry-over',()=>{
  it('Steal 10 with DEX 51 against Poring (DEX 6) rolls each line at rate x 86 / 100 (pc.cpp:6841,6871)',()=>{
    const f=skillTest({job:'Thief',stats:{dex:51},skills:{TF_STEAL:10}})
    // rate = (51-6)/2 + 60 + 4 = 86; Jellopy 7000 -> 6020 of 10000, the Knife line 100 -> 86.
    use(f as never,'TF_STEAL',10,scripted([6020,85]).rng)
    expect(Object.values(f.draft.state.account.storage.pieces).some(piece=>piece.itemId===1202)).toBe(true)
    expect(f.draft.state.characters.c1!.carried).toEqual({})
    expect(f.monster.stolen).toBe(1)
    const g=skillTest({job:'Thief',stats:{dex:51},skills:{TF_STEAL:10}})
    use(g as never,'TF_STEAL',10,scripted([6019]).rng)
    expect(g.draft.state.account.storage.stacks[909]).toBe(1)
    // A robbed monster gives nothing more and a rule no longer aims Steal at it.
    use(g as never,'TF_STEAL',10,scripted([0]).rng)
    expect(g.draft.state.account.storage.stacks[909]).toBe(1)
    expect(skillHandler(50)!.usableOn!(g.player,g.monster)).toBe(false)
  })
  it('Steal fails without closing the monster when every line misses',()=>{
    const f=skillTest({job:'Thief',stats:{dex:51},skills:{TF_STEAL:10}})
    use(f as never,'TF_STEAL',10,scripted([9999,9999,9999,9999,9999,9999,9999,9999]).rng)
    expect(f.monster.stolen).toBeUndefined()
  })
  it('Hiding toggles the Hiding status for 30 s at level 1 (hiding.cpp:17-22)',()=>{
    const f=fixed({TF_HIDING:1})
    use(f,'TF_HIDING',1)
    expect(f.player.statuses.Hiding).toMatchObject({level:1,endsAtMs:30000})
    use(f,'TF_HIDING',1)
    expect(hasStatus(f.player,'Hiding')).toBe(false)
  })
  it('Envenom 10 deals 100% + 150 as Poison and poisons at 50% for 60 s, halved on a monster (envenom.cpp:15; status.cpp poison resistance)',()=>{
    const f=fixed(),{rng,rates}=scripted()
    expect(use(f,'TF_POISON',10,rng)).toEqual([250])
    expect(rates).toEqual([5000])
    expect(f.monster.statuses.Poison).toMatchObject({level:10,endsAtMs:30000})
  })
  it('Envenom that misses still deals its flat part but does not poison',()=>{
    const f=fixed(),{rng,rates}=scripted([99])
    f.monster.flee=10000
    expect(use(f,'TF_POISON',1,rng)).toEqual([15])
    expect(rates).toEqual([])
  })
  it('Detoxify ends Poison and Deadly Poison only (detoxify.cpp:14-15)',()=>{
    const f=fixed()
    f.monster.statuses={Poison:{level:1,endsAtMs:9000},Dpoison:{level:1,endsAtMs:9000},Blind:{level:1,endsAtMs:9000}}
    use(f,'TF_DETOXIFY',1)
    expect(Object.keys(f.monster.statuses)).toEqual(['Blind'])
  })
  it('Sand Attack deals 130% as Earth and blinds at 20% for 30 s (sandattack.cpp:13,18)',()=>{
    const f=fixed(),{rng,rates}=scripted()
    expect(use(f,'TF_SPRINKLESAND',1,rng)).toEqual([130])
    expect(rates).toEqual([2000])
    expect(f.monster.statuses.Blind).toMatchObject({endsAtMs:30000})
  })
  it('Throw Stone from a monster deals 30 (battle.cpp:6343-6347)',()=>{
    const f=fixed({TF_THROWSTONE:1}),{rng}=scripted([],[false,false])
    const ctx=f.context('TF_THROWSTONE',1)
    f.step.rng=rng
    skillHandler(ctx.skill.id)!.use({...ctx,rng,caster:f.monster,target:f.player})
    expect(f.step.events!.filter(e=>e.kind==='skillDamage').map(e=>e.damage)).toEqual([30])
  })
  it('Throw Stone deals 50, tries Stun 3% then Blind 3% (battle.cpp:6343; stonefling.cpp:17-18) and needs no stone',()=>{
    const f=fixed({TF_THROWSTONE:1}),{rng,rates}=scripted([],[false,true])
    expect(use(f,'TF_THROWSTONE',1,rng)).toEqual([50])
    expect(rates).toEqual([300,300])
    expect(hasStatus(f.monster,'Blind')).toBe(true)
    const character=f.draft.state.characters.c1!
    expect(character.carried[7049]).toBeUndefined()
    expect(skillProblem(character,f.player,{kind:'skill',skillId:152,level:1},f.enc,f.step.data,0,null,f.monster)).toBeNull()
  })
  it('registers the five carry-overs and leaves Pick Stone and Back Slide out',()=>{
    for(const id of [50,51,53,149,152]) expect(hasSkillHandler(id)).toBe(true)
    for(const id of [150,151]) expect(hasSkillHandler(id)).toBe(false)
  })
})
