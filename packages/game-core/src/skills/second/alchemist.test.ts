import {describe,expect,it} from 'vitest'
import {skillTest} from '../testkit.ts'
import {skillHandler,hasSkillHandler,type SkillContext} from '../registry.ts'
import {requiredItems} from '../pipeline.ts'
import {tickZonesAt} from '../zones.ts'
import {itemHealing} from '../../items/consumables.ts'
import {createRng,type Rng} from '../../rng.ts'
import {breakEquip} from '../../statuses/gear-break.ts'
import {addBonus,emptyBonusSet} from '../../equipment/bonus-set.ts'
import {refundCast} from './alchemist.ts'
import {addCharacter,debugGame,duel,play} from '../../engine/test-kit.ts'
import {loadTestData} from '../../data/test-data.ts'
import '../all.ts'

type Fight=ReturnType<typeof skillTest>
const lowest=():Rng=>({...createRng(1),int:(min:number)=>min})
function fixed(skills:Record<string,number>={},type:'1hAxe'|'Mace'='1hAxe'){
  const f=skillTest({job:'Alchemist',skills,stats:{dex:150},target:{hp:100000,maxHp:100000,def:0,def2:0,flee:0,element:'Neutral',elementLevel:1,size:'Large'}})
  f.player.baseAtk=0;f.player.weapon={atk:100,level:1,type,element:'Neutral',refine:0}
  return f
}
function run(f:Fight,ctx:SkillContext){skillHandler(ctx.skill.id)!.use(ctx);return f.step.events!.filter(e=>e.kind==='skillDamage').map(e=>e.damage)}
function use(f:Fight,name:string,level:number){return run(f,f.context(name,level))}
function onSelf(f:Fight,name:string,level:number,refunds:number[][]=[]):SkillContext{
  return {...f.context(name,level),target:f.player,refundItem:(id,amount)=>{refunds.push([id,amount])}}
}

describe('Alchemist reference skills',()=>{
  it('Axe Mastery 10: + 30 with an axe, nothing with a mace',()=>{
    expect(use(fixed({AM_AXEMASTERY:10}),'MC_MAMMONITE',1)).toEqual([180])
    expect(use(fixed({AM_AXEMASTERY:10},'Mace'),'MC_MAMMONITE',1)).toEqual([150])
  })
  it('Potion Research 5: a Red Potion (45) heals 45 × 127% = 57 at VIT 1 instead of 45',()=>{
    const f=fixed(),ch=f.draft.state.characters.c1!,red=f.step.data.item(501)!
    expect(itemHealing(red,f.player,ch,lowest(),f.step.data).hp).toBe(45)
    expect(itemHealing(red,f.player,{...ch,skills:{...ch.skills,227:5}},lowest(),f.step.data).hp).toBe(57)
  })
  it('Demonstration 1 burns every enemy each second for 120% Fire',()=>{
    const f=fixed();f.enc.monsters.push({...f.monster,id:'m2'})
    use(f,'AM_DEMONSTRATION',1)
    expect(f.enc.zones).toHaveLength(1)
    f.step.atMs=1000;f.enc.nowMs=1000;tickZonesAt(f.step)
    expect(f.step.events!.filter(e=>e.kind==='skillDamage').map(e=>e.damage)).toEqual([120,120])
  })
  it.each([[1,80],[5,240]])('Acid Terror %i: (base − VIT DEF) × (50 + 50 × level)%, DEF, Flee and masteries ignored',(level,expected)=>{
    const f=fixed({AM_AXEMASTERY:10});f.monster.def=50;f.monster.def2=20;f.monster.flee=1000
    expect(use(f,'AM_ACIDTERROR',level)).toEqual([expected])
  })
  it('Acid Terror 5 makes the target bleed about 15% of the time',()=>{
    let bleeding=0
    for(let seed=1;seed<=300;seed++){
      const f=fixed();f.monster.stats={...f.monster.stats,vit:0,luk:0};f.monster.level=f.player.level;f.step.rng=createRng(seed)
      use(f,'AM_ACIDTERROR',5)
      if(f.monster.statuses.Bleeding!==undefined){bleeding++;expect(f.monster.statuses.Bleeding.endsAtMs).toBe(120000)}
    }
    expect(Math.abs(bleeding/300-0.15)).toBeLessThan(0.06)
  })
  it('Potion Pitcher throws the level\'s potion (Red at 1, Blue at 5)',()=>{
    const f=fixed(),skill=f.step.data.skillByName('AM_POTIONPITCHER')!
    expect(requiredItems(skill,1).map(i=>i.itemId)).toEqual([501])
    expect(requiredItems(skill,5).map(i=>i.itemId)).toEqual([505])
  })
  it('Potion Pitcher 1 with Potion Research 5: 45 × 135% = 60, × (100 + 2 × 50 VIT)% = 120',()=>{
    const f=fixed({AM_POTIONPITCHER:1,AM_LEARNINGPOTION:5});f.step.rng=lowest()
    f.player.stats={...f.player.stats,vit:50};f.player.hp=1
    run(f,onSelf(f,'AM_POTIONPITCHER',1))
    expect(f.player.hp).toBe(121)
  })
  it('Potion Pitcher 5 (Blue Potion, 40 SP): 40 × 150% = 60, × (100 + 2 × 50 INT)% = 120 SP',()=>{
    const f=fixed({AM_POTIONPITCHER:5});f.step.rng=lowest()
    f.player.stats={...f.player.stats,int:50};f.player.sp=0;f.player.maxSp=1000
    run(f,onSelf(f,'AM_POTIONPITCHER',5))
    expect(f.player.sp).toBe(120)
  })
  it('Chemical Protection Weapon guards a held weapon; on a monster it fails and gives the Glistening Coat back',()=>{
    const f=fixed(),refunds:number[][]=[]
    run(f,onSelf(f,'AM_CP_WEAPON',1,refunds))
    expect(f.player.statuses.Cp_Weapon).toMatchObject({endsAtMs:120000})
    run(f,{...f.context('AM_CP_WEAPON',1),refundItem:(id,amount)=>{refunds.push([id,amount])}})
    expect(f.monster.statuses.Cp_Weapon).toBeUndefined()
    expect(refunds).toEqual([[7139,1]])
  })
  it('Chemical Protection Weapon fails on a broken weapon (unequipped in the reference) and refunds the coat',()=>{
    const f=fixed(),refunds:number[][]=[]
    f.player.statuses={...f.player.statuses,BrokenWeapon:{endsAtMs:Number.MAX_SAFE_INTEGER,level:0}}
    run(f,onSelf(f,'AM_CP_WEAPON',1,refunds))
    expect(f.player.statuses.Cp_Weapon).toBeUndefined()
    expect(refunds).toEqual([[7139,1]])
  })
  it.each([['AM_CP_SHIELD','Cp_Shield','Guard',0],['AM_CP_HELM','Cp_Helm','Cap',0],['CR_FULLPROTECTION','Cp_Shield','Guard',1]] as const)(
    '%s with the rule "self lacks %s": passed over while there is nothing left to protect, and over after one cast otherwise (it was cast without end)',(name,status,piece,bareCasts)=>{
    const data=loadTestData(),skill=data.skillByName(name)!
    const casts=(gear:string[])=>{
      const built=addCharacter(debugGame(),data,{job:'Creator',baseLevel:90,jobLevel:50,stats:{str:40,vit:60},gear,skills:{[name]:5},carried:{Coating_Bottle:20}}).state
      const state=play(built,data,{kind:'setSkillRules',characterId:'c1',rules:[{id:'r',when:{kind:'selfLacksStatus',status},then:{kind:'skill',skillId:skill.id,level:5}}]})
      const {events}=duel(state,data,1023,60_000)
      return {casts:events.filter(e=>e.kind==='skillUsed'&&e.skillId===skill.id).length,blows:events.filter(e=>e.kind==='attack'&&e.sourceId==='c1').length}
    }
    const bare=casts([]),worn=casts([piece])
    // Full Protection guards the knife and shirt a new character has: once.
    expect(bare.casts).toBe(bareCasts)
    expect(bare.blows).toBeGreaterThan(5)
    expect(worn.casts).toBe(1)
  })
  it('an axe in the left hand keeps a dual-wielded weapon from breaking (skill.cpp:1979-1981)',()=>{
    const f=fixed()
    f.player.weapon={atk:100,level:1,type:'Dagger',element:'Neutral',refine:0}
    expect(breakEquip(f.step,f.monster,f.player,['weapon'],10000)).toEqual(['weapon'])
    const g=fixed()
    g.player.weapon={atk:100,level:1,type:'Dagger',element:'Neutral',refine:0}
    g.player.leftWeapon={atk:100,level:1,type:'1hAxe',element:'Neutral',refine:0}
    expect(breakEquip(g.step,g.monster,g.player,['weapon'],10000)).toEqual([])
  })
  it('a refund gives back what the cast paid: a waived gemstone is not refunded',()=>{
    const f=fixed(),refunds:number[][]=[],ctx=onSelf(f,'MG_SAFETYWALL',1,refunds)
    refundCast(ctx)
    expect(refunds).toEqual([[717,1]])
    refunds.length=0
    f.player.bonuses=emptyBonusSet();addBonus(f.player.bonuses,'main',{kind:'noGemstones'})
    refundCast(ctx)
    expect(refunds).toEqual([])
  })
  it('Chemical Protection Weapon fails on bare hands',()=>{
    const f=fixed(),refunds:number[][]=[];f.player.weapon={...f.player.weapon,type:'Fist'}
    run(f,onSelf(f,'AM_CP_WEAPON',1,refunds))
    expect(f.player.statuses.Cp_Weapon).toBeUndefined()
    expect(refunds).toEqual([[7139,1]])
  })
  it('keeps the crafting and plant-summon skills unregistered; the homunculus skills are built in stage 6',()=>{
    const f=fixed()
    for(const name of ['AM_PHARMACY','AM_TWILIGHT1','AM_TWILIGHT2','AM_TWILIGHT3','AM_BERSERKPITCHER','AM_REST','AM_CANNIBALIZE','AM_SPHEREMINE'])
      expect(hasSkillHandler(f.step.data.skillByName(name)!.id)).toBe(false)
    for(const name of ['AM_AXEMASTERY','AM_LEARNINGPOTION','AM_DEMONSTRATION','AM_ACIDTERROR','AM_POTIONPITCHER','AM_CP_WEAPON','AM_CP_SHIELD','AM_CP_ARMOR','AM_CP_HELM','AM_CALLHOMUN','AM_RESURRECTHOMUN','AM_BIOETHICS'])
      expect(hasSkillHandler(f.step.data.skillByName(name)!.id)).toBe(true)
  })
})
