import { describe, expect, it } from 'vitest'
import type { Skill } from '@ro-idle/game-data'
import { statusFight } from '../statuses/test-kit.ts'
import { beginSkill, castMsOf, afterCastDelayMs, finishCast, itemRequirements, skillCost, skillProblem, skillReachCells, magicHit } from './pipeline.ts'
import { addBonus, emptyBonusSet } from '../equipment/bonus-set.ts'
import { registerSkill } from './registry.ts'
import { hurt } from '../fight/damage.ts'
import { stepEncounter } from '../fight/step.ts'
import { applyStatus } from '../statuses/engine.ts'
import { rollDefense } from '../combat/defense.ts'
import { lowRolls } from '../combat/test-kit.ts'
import './all.ts'

function fixture(name:string, level=1) {
  const fight=statusFight()
  const skill=fight.step.data.skillByName(name)!
  const character={...fight.draft.state.characters.c1!,skills:{[skill.id]:level}}
  fight.draft.state.characters.c1=character
  fight.player.skills=character.skills
  registerSkill(skill.id,{use(){}})
  const action={kind:'skill' as const,skillId:skill.id,level}
  const problem=()=>skillProblem(character,fight.player,action,fight.enc,fight.step.data,1_000_000)
  return {...fight,skill,character,action,problem}
}

describe('stage 5 skill pipeline',()=>{
  it('truncates castfix before player-only Slowcast/Suffragium (skill.cpp:10194-10226)',()=>{
    const f=fixture('MG_FIREBOLT')
    const skill={...f.skill,castTime:[101]}
    f.player.stats.dex=75
    f.player.statuses={Slowcast:{level:1,endsAtMs:10000,vals:[100]}}
    expect(castMsOf(f.player,skill,1)).toBe(100)
    expect(castMsOf({...f.player,kind:'monster'},skill,1)).toBe(50)
  })
  it('Memorize ignores item-granted casts and DEX-instant casts, but counts IgnoreStatus learned casts (:10140,10172)',()=>{
    const f=fixture('MG_FIREBOLT')
    f.player.statuses={Memorize:{level:1,endsAtMs:10000,vals:[5]}}
    f.character.skills={};f.player.skills={}
    f.player.bonuses={...emptyBonusSet(),grantedSkills:{[f.skill.id]:1}}
    f.player.stats.dex=75
    expect(castMsOf(f.player,{...f.skill,castTime:[1000]},1)).toBe(500)
    beginSkill(f.step,f.player,f.character,f.action)
    expect(f.player.statuses.Memorize?.vals).toEqual([5])
    delete f.player.casting
    f.character.skills={[f.skill.id]:1};f.player.skills=f.character.skills
    f.player.stats.dex=150
    beginSkill(f.step,f.player,f.character,f.action)
    expect(f.player.statuses.Memorize?.vals).toEqual([5])
    f.player.stats.dex=75
    f.player.cooldowns={}
    beginSkill(f.step,f.player,f.character,f.action)
    expect(f.player.statuses.Memorize?.vals).toEqual([4])
  })
  it('lets an area skill select and reveal the sole hidden enemy, while a bolt cannot',()=>{
    const f=fixture('MG_FIREBALL')
    f.monster.statuses={Hiding:{endsAtMs:5000,level:1}}
    expect(f.problem()).toBe(null)
    registerSkill(f.skill.id,{use(ctx){
      expect(ctx.target?.id).toBe(f.monster.id)
      magicHit(ctx,ctx.target!,{ratioPercent:80})
    }})
    f.player.stats.dex=150
    beginSkill(f.step,f.player,f.character,f.action)
    expect(f.step.events!.some(e=>e.kind==='skillUsed')).toBe(true)
    expect(f.monster.statuses.Hiding).toBeUndefined()
    const bolt=fixture('MG_FIREBOLT')
    bolt.monster.statuses={Hiding:{endsAtMs:5000,level:1}}
    expect(bolt.problem()).toBe('noTarget')
  })
  it('uses reference casts for Storm Gust and Fire Bolt (skill.cpp:10136)',()=>{
    const {player,step}=statusFight()
    const gust=step.data.skillByName('WZ_STORMGUST')!,bolt=step.data.skillByName('MG_FIREBOLT')!
    player.stats.dex=75
    expect(castMsOf(player,gust,10)).toBe(7500)
    expect(afterCastDelayMs(player,gust,10)).toBe(5000)
    player.stats.dex=150;expect(castMsOf(player,gust,10)).toBe(0)
    player.stats.dex=1;expect(castMsOf(player,bolt,10)).toBe(6953)
    expect(bolt.hitCount[9]).toBe(10)
  })
  it('adds percentage costs from current/maximum HP/SP, then gear in reference order (:9764-9804)',()=>{
    const {player,step}=statusFight()
    const base=step.data.skillByName('MG_FIREBOLT')!
    const skill:Skill={...base,requires:{...base.requires,hpCost:[3],spCost:[7],hpRateCost:[10],spRateCost:[-20]}}
    player.hp=103;player.maxSp=107
    expect(skillCost(skill,1,player)).toEqual({hp:13,sp:28,zeny:0})
    player.bonuses={untranslated:[],main:{totals:{spCostPercent:-25},keyed:{skillSpCostReduction:{[skill.id]:3}}}}
    expect(skillCost(skill,1,player)).toEqual({hp:13,sp:18,zeny:0})
  })
  it('requires the five spheres and Fury listed for Asura Strike (:9303; skill_db)',()=>{
    const f=fixture('MO_EXTREMITYFIST')
    expect(f.problem()).toBe('spheres')
    f.player.spheres=5
    expect(f.problem()).toBe('status')
    f.player.statuses={Explosionspirits:{endsAtMs:10000,level:1}}
    expect(f.problem()).toBe(null)
  })
  it('requires an instrument for Melody Strike and a shield for Auto Guard',()=>{
    const bard=fixture('BA_MUSICALSTRIKE')
    bard.player.weapon={...bard.player.weapon,type:'Bow'}
    expect(bard.problem()).toBe('weapon')
    const guard=fixture('CR_AUTOGUARD')
    expect(guard.problem()).toBe('state')
    guard.character.equipment.leftHand='shield'
    expect(guard.problem()).toBe(null)
    guard.player.leftWeapon={...guard.player.weapon,type:'Dagger'}
    expect(guard.problem()).toBe('state')
  })
  it('Into the Abyss: Safety Wall needs and takes no Blue Gemstone (skill.cpp:9936-9946, review H7)',()=>{
    const f=fixture('MG_SAFETYWALL',10)
    f.character.carried={717:2}
    f.player.statuses={Intoabyss:{level:1,endsAtMs:1_000_000}}
    const sp=f.player.sp
    beginSkill(f.step,f.player,f.character,f.action)
    f.step.atMs=f.enc.next[f.player.id]!;f.enc.nowMs=f.step.atMs
    finishCast(f.step,f.player,f.character)
    expect(f.player.sp).toBe(sp-40)
    expect(f.draft.state.characters.c1!.carried[717]).toBe(2)
    f.character.carried={}
    expect(f.problem()).toBe(null)
  })
  it('Mistress card: gem stones are free, Hocus Pocus and Ganbantein take one fewer, at least one (review H7)',()=>{
    const f=statusFight(),data=f.step.data
    const of=(id:number)=>itemRequirements(data.skill(id)!,1,f.player)
    expect(of(16)).toEqual([{itemId:716,amount:1}])
    expect(of(290)).toEqual([{itemId:715,amount:2}])
    f.player.bonuses=emptyBonusSet();addBonus(f.player.bonuses,'main',{kind:'noGemstones'})
    expect(of(16)).toEqual([])
    expect(of(285)).toEqual([])
    expect(of(290)).toEqual([{itemId:715,amount:1}])
    expect(of(483)).toEqual([{itemId:715,amount:1},{itemId:717,amount:1}])
  })
  it('pays the Blue Gemstone only at cast end, rechecks stock, and never pays on interruption',()=>{
    const f=fixture('MG_SAFETYWALL',10)
    expect(f.problem()).toBe('item')
    f.character.carried={717:2}
    expect(f.problem()).toBe(null)
    const sp=f.player.sp
    beginSkill(f.step,f.player,f.character,f.action)
    expect(f.player.sp).toBe(sp)
    expect(f.character.carried[717]).toBe(2)
    hurt(f.step,f.monster,f.player,1)
    expect(f.player.casting).toBeUndefined()
    expect(f.player.sp).toBe(sp)
    expect(f.character.carried[717]).toBe(2)
    beginSkill(f.step,f.player,f.character,f.action)
    f.step.atMs=f.enc.next[f.player.id]!;f.enc.nowMs=f.step.atMs
    finishCast(f.step,f.player,f.character)
    expect(f.player.sp).toBe(sp-40)
    expect(f.draft.state.characters.c1!.carried[717]).toBe(1)
    beginSkill(f.step,f.player,f.draft.state.characters.c1!,f.action)
    f.step.world!.takeCarried('c1',717,1)
    f.step.atMs=f.enc.next[f.player.id]!;f.enc.nowMs=f.step.atMs
    finishCast(f.step,f.player,f.draft.state.characters.c1!)
    expect(f.player.sp).toBe(sp-40)
  })
  it('reads a negative skill range as that many cells, whatever the weapon (skill.cpp:330-334, skillrange_from_weapon: 0)',()=>{
    const {player,step}=statusFight()
    const asura=step.data.skillByName('MO_EXTREMITYFIST')!
    player.attackRangeCells=4
    expect(skillReachCells(asura,1,player)).toBe(2)
    // Double Strafe: range -9 with a 5-cell bow reaches 9 (+ Vulture's Eye), not 13.
    const strafe=step.data.skillByName('AC_DOUBLE')!
    player.attackRangeCells=5
    player.skills={...player.skills,[step.data.skillByName('AC_VULTURE')!.id]:0}
    expect(skillReachCells(strafe,1,player)).toBe(9)
  })
  it('pays spheres at cast end and reduces only hard defense during a cast (:9094)',()=>{
    const f=fixture('MO_EXTREMITYFIST')
    f.player.spheres=5
    f.player.statuses={Explosionspirits:{endsAtMs:10000,level:1}}
    const sp=f.player.sp
    beginSkill(f.step,f.player,f.character,f.action)
    expect(f.player.spheres).toBe(5)
    expect(f.player.sp).toBe(sp)
    f.player.def=41
    f.player.casting!.defenseReduction=25
    expect(rollDefense(f.monster,f.player,lowRolls).hard).toBe(31)
    f.step.atMs=f.enc.next[f.player.id]!;f.enc.nowMs=f.step.atMs
    finishCast(f.step,f.player,f.character)
    expect(f.player.spheres).toBe(0)
    expect(rollDefense(f.monster,f.player,lowRolls).hard).toBe(41)
  })
  it('combines Bragi additively with gear, then Suffragium, and honors the delay floor (:10170,10226,10463)',()=>{
    const {player,step}=statusFight()
    const gust=step.data.skillByName('WZ_STORMGUST')!
    player.stats.dex=75
    player.bonuses={untranslated:[],main:{keyed:{castTimePercent:{All:-10}}}}
    player.statuses={Poembragi:{endsAtMs:10000,level:1,vals:[20,40]},Suffragium:{endsAtMs:10000,level:1,vals:[15]}}
    // float(1 - float(.30)) * 7500 truncates to 5249 before Suffragium: trunc(5249*.85)=4461.
    expect(castMsOf(player,gust,10)).toBe(4461)
    expect(afterCastDelayMs(player,gust,10)).toBe(3000)
    player.statuses={...player.statuses,Poembragi:{endsAtMs:10000,level:1,vals:[100,100]}}
    // max((int32)time, 0) (skill.cpp:10493): a full reduction leaves no delay; 100 ms is the cast-start floor.
    expect(afterCastDelayMs(player,gust,10)).toBe(0)
  })
  it('CastDelayFlags IgnoreStatus skips Bragi and IgnoreItemBonus skips bDelayRate (skill.cpp:10450-10475)',()=>{
    const {player,step}=statusFight()
    const gust=step.data.skillByName('WZ_STORMGUST')!
    player.bonuses={untranslated:[],main:{totals:{skillDelayPercent:-10}}}
    player.statuses={Poembragi:{endsAtMs:10000,level:1,vals:[20,40]}}
    // 5000 * float(1 - .50) = 2500 with both; without Bragi float(1 - .1f) = 0.89999998 so 4499; without gear 3000.
    expect(afterCastDelayMs(player,gust,10)).toBe(2500)
    expect(afterCastDelayMs(player,{...gust,castDelayFlags:['IgnoreStatus']},10)).toBe(4499)
    expect(afterCastDelayMs(player,{...gust,castDelayFlags:['IgnoreItemBonus']},10)).toBe(3000)
    expect(afterCastDelayMs(player,{...gust,castDelayFlags:['IgnoreStatus','IgnoreItemBonus']},10)).toBe(5000)
  })
  it('gives monsters a fixed 100 ms delay and adds a negative delay to the attack motion (skill.cpp:10392-10397, review H3)',()=>{
    const {player,step}=statusFight()
    const gust=step.data.skillByName('WZ_STORMGUST')!
    expect(afterCastDelayMs({...player,kind:'monster'},gust,10)).toBe(100)
    player.attackMotionMs=432
    expect(afterCastDelayMs(player,{...gust,afterCastDelay:[-300]},1)).toBe(732)
  })
  it('blocks casts under NoCast states even if a skill rule is always true',()=>{
    const f=fixture('MG_FIREBOLT')
    f.player.statuses={Silence:{endsAtMs:10000,level:1}}
    expect(f.problem()).toBe('silenced')
    f.player.statuses={Freeze:{endsAtMs:10000,level:1}}
    expect(f.problem()).toBe('state')
  })
  it('consumes Suffragium and one Memorize use when the cast starts, including interrupted casts',()=>{
    const f=fixture('MG_FIREBOLT')
    f.player.statuses={Suffragium:{endsAtMs:10000,level:1,vals:[15]},Memorize:{endsAtMs:10000,level:1,vals:[2]}}
    beginSkill(f.step,f.player,f.character,f.action)
    expect(f.player.statuses.Suffragium).toBeUndefined()
    expect(f.player.statuses.Memorize!.vals).toEqual([1])
    hurt(f.step,f.monster,f.player,1)
    expect(f.player.statuses.Memorize!.vals).toEqual([1])
    beginSkill(f.step,f.player,f.character,f.action)
    expect(f.player.statuses.Memorize).toBeUndefined()
  })
  it('applies a skill own cast rule after castfix truncation, and a forced instant cast keeps Suffragium (unit.cpp:2384-2391, skill.cpp:10207)',()=>{
    const f=fixture('MG_FIREBOLT')
    f.player.stats.dex=75
    // Fire Bolt 1: 700 * 75/150 = 350; Bragi 10% -> float(.9f) * 350 = 314.99 -> 314; doubled by the own rule = 628.
    f.player.statuses={Poembragi:{endsAtMs:10000,level:1,vals:[10,0]}}
    registerSkill(f.skill.id,{castMs:(_caster,_level,ms)=>ms*2,use(){}})
    expect(castMsOf(f.player,f.skill,1)).toBe(628)
    registerSkill(f.skill.id,{castMs:()=>-1,use(){}})
    f.player.statuses={Suffragium:{endsAtMs:10000,level:1,vals:[15]}}
    expect(castMsOf(f.player,f.skill,1)).toBe(0)
    beginSkill(f.step,f.player,f.character,f.action)
    expect(f.player.statuses.Suffragium).toBeDefined()
    registerSkill(f.skill.id,{use(){}})
  })
  it('leaves a monster caster Suffragium in place, as skill_castfix_sc returns first for monsters (skill.cpp:10210)',()=>{
    const f=fixture('MG_FIREBOLT')
    f.monster.statuses={Suffragium:{endsAtMs:10000,level:1,vals:[15]}}
    f.monster.skills={[f.skill.id]:1};f.monster.sp=f.monster.maxSp=1000
    beginSkill(f.step,f.monster,f.character,f.action)
    expect(f.monster.casting?.skillId).toBe(f.skill.id)
    expect(f.monster.statuses.Suffragium).toBeDefined()
  })
  it('passes over unusable rules and advances through ten minutes even when incapacitated',()=>{
    const f=fixture('MG_SAFETYWALL')
    f.character.skillRules=[{id:'r',when:{kind:'always'},then:f.action}]
    f.monster.hp=f.monster.maxHp=1_000_000_000
    f.player.hp=f.player.maxHp=1_000_000_000
    f.enc.next[f.player.id]=100
    f.enc.next[f.monster.id]=1000000
    const normal=stepEncounter(f.enc,500,f.step.rng,f.step.data,{world:f.step.world!})
    expect(normal.events.some(e=>e.kind==='attack')).toBe(true)
    expect(normal.events.some(e=>e.kind==='skillUsed')).toBe(false)
    applyStatus(f.step,f.player,'Freeze',{source:f.monster,level:1,durationMs:600001,ratePer10000:10000,noRateDef:true,noTickDef:true})
    const held=stepEncounter(f.enc,600000,f.step.rng,f.step.data,{world:f.step.world!})
    expect(held.encounter.nowMs).toBe(600000)
    expect(held.result).toBe('timeout')
  })
  it('refuses a shield skill once the shield is stripped or broken (skill.cpp:9062-9066)',()=>{
    const f=fixture('CR_SHIELDCHARGE')
    f.character.equipment={...f.character.equipment,leftHand:'shield'}
    expect(f.problem()).not.toBe('state')
    for(const name of ['Stripshield','BrokenShield']){
      f.player.statuses={[name]:{endsAtMs:5000,level:1}}
      expect(f.problem(),name).toBe('state')
    }
  })
})
