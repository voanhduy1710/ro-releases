import {describe,expect,it} from 'vitest'
import {skillTest} from '../testkit.ts'
import {skillHandler} from '../registry.ts'
import {hurt} from '../../fight/damage.ts'
import {tickZonesAt} from '../zones.ts'
import {applyStatus,hasStatus} from '../../statuses/engine.ts'
import {magicalDamage} from '../../combat/magical.ts'
import {computeDerived} from '../../derive/derived.ts'
import {createRng} from '../../rng.ts'
import './crusader.ts'

function fixed(){
  const f=skillTest({job:'Crusader',stats:{dex:150},target:{hp:100000,maxHp:100000,def:0,def2:0,mdef:0,mdef2:0,flee:0,element:'Neutral',size:'Medium'}})
  f.player.baseAtk=0;f.player.weapon={atk:100,level:1,type:'1hSword',element:'Neutral',refine:0}
  f.player.matkMin=f.player.matkMax=100
  return f
}
describe('Crusader reference skills',()=>{
  it('monster Shield Boomerang uses base ATK + ATK2 and applies DEF after the ratio (battle.cpp:4075-4076)',()=>{
    const f=fixed()
    f.monster.baseAtk=30;f.monster.atkMax=200
    f.player.def=50;f.player.def2=3;f.player.flee=0
    const ctx={...f.context('CR_SHIELDBOOMERANG',5),caster:f.monster,target:f.player}
    skillHandler(251)!.use(ctx)
    // (30+200)*250/100 = 575; 50% DEF -> 287; player VIT DEF 3 -> 3*3/10 + rnd(0,max(0,9/150-0-1)) + 3/2 = 1 (battle.cpp:4808-4811) -> 286.
    expect(f.step.events!.find(e=>e.kind==='skillDamage')).toMatchObject({damage:286})
  })
  it('Faith 10 adds 2000 flat HP before percentages and 50 percent Holy resistance',()=>{
    const f=skillTest({job:'Crusader',skills:{CR_TRUST:10}}),ch=f.draft.state.characters.c1!,data=f.step.data,state=f.draft.state
    const plain=computeDerived({...ch,skills:{}},state,data),faith=computeDerived(ch,state,data)
    expect(faith.maxHp-plain.maxHp).toBe(2000)
    const target={...f.player,mdef:0,mdef2:0,element:'Neutral' as const}
    expect(magicalDamage(f.monster,target,{skillId:19,level:1,ratioPercent:100,hits:1,element:'Holy',fixedDamage:100},createRng(1),data)).toBe(50)
  })
  it.each([[1,120],[5,200]])('Shield Charge %i ratio and knockback',(level,expected)=>{
    const f=fixed(),ctx=f.context('CR_SHIELDCHARGE',level)
    skillHandler(ctx.skill.id)!.use(ctx)
    expect(f.step.events!.find(e=>e.kind==='skillDamage')).toMatchObject({damage:expected})
    expect(f.step.events!.some(e=>e.kind==='knockedBack')).toBe(true)
  })
  it('Shield Boomerang reduces baseAtk + weight/10 + refine*4 by DEF before its 250-percent ratio',()=>{
    const f=fixed(),ch=f.draft.state.characters.c1!
    f.draft.state.account.storage.pieces.shield={id:'shield',itemId:2104,refine:7,cards:[]}
    f.draft.state.characters.c1={...ch,equipment:{leftHand:'shield'}}
    f.player.baseAtk=30;f.monster.def=50;f.monster.def2=3
    const ctx=f.context('CR_SHIELDBOOMERANG',5);skillHandler(ctx.skill.id)!.use(ctx)
    // (30+60+28)*50/100 -3 = 56; floor(56*250/100)=140.
    expect(f.step.events!.find(e=>e.kind==='skillDamage')).toMatchObject({damage:140})
  })
  it.each([[1,134],[10,450]])('Holy Cross %i splits its one total into two displayed hits',(level,expected)=>{
    const f=fixed(),ctx=f.context('CR_HOLYCROSS',level);skillHandler(ctx.skill.id)!.use(ctx)
    expect(f.step.events!.find(e=>e.kind==='skillDamage')).toMatchObject({damage:expected,hits:2})
  })
  it('Auto Guard 10 blocks at 29 percent roll but not 30; Shrink pushes attackers two cells',()=>{
    const f=fixed();f.step.world=null
    skillHandler(249)!.use(f.context('CR_AUTOGUARD',10))
    f.step.rng={next:()=>0,int:()=>29,chance:()=>false,state:()=>0}
    expect(hurt(f.step,f.monster,f.player,100)).toBe(0)
    f.step.rng={next:()=>0,int:()=>30,chance:()=>false,state:()=>0}
    expect(hurt(f.step,f.monster,f.player,100)).toBe(100)
    skillHandler(1002)!.use(f.context('CR_SHRINK'))
    f.step.rng={next:()=>0,int:()=>0,chance:()=>true,state:()=>0}
    hurt(f.step,f.monster,f.player,100)
    expect(f.step.events!.find(e=>e.kind==='knockedBack')).toMatchObject({cells:2})
  })
  it.each([[1,81],[5,21]])('Defender %i subtracts its truncated ranged weapon reduction',(level,expected)=>{
    const f=fixed();f.step.world=null;skillHandler(257)!.use(f.context('CR_DEFENDER',level))
    expect(hurt(f.step,f.monster,f.player,101,{sourceId:'m1',amount:101,kind:'weapon',ranged:true,skillId:null,blocked:false})).toBe(expected)
    expect(hurt(f.step,f.monster,f.player,101,{sourceId:'m1',amount:101,kind:'magic',ranged:true,skillId:19,blocked:false})).toBe(101)
  })
  it('Reflect Shield returns 40 percent short weapon damage once, even when both have reflection',()=>{
    const f=fixed();f.step.world=null;f.player.hp=f.player.maxHp=10000
    skillHandler(252)!.use(f.context('CR_REFLECTSHIELD',10))
    f.monster.statuses={ReflectShield:{level:10,endsAtMs:10000,vals:[40]}}
    const hp=f.monster.hp
    expect(hurt(f.step,f.monster,f.player,100)).toBe(100)
    expect(f.monster.hp).toBe(hp-40)
    expect(f.player.hp).toBe(9900)
  })
  it('Reflect Shield returns at most the reflector max HP (battle.cpp:6911)',()=>{
    const f=fixed();f.step.world=null;f.player.hp=f.player.maxHp=1000
    skillHandler(252)!.use(f.context('CR_REFLECTSHIELD',10))
    f.monster.hp=f.monster.maxHp=100000
    hurt(f.step,f.monster,f.player,5000)
    expect(f.monster.hp).toBe(100000-1000)
  })
  it('Spear Quicken 1 contributes 210 and level 10 contributes 300 to the shared quicken maximum',()=>{
    const f=skillTest({job:'Crusader'}),plain=f.player.attackMotionMs
    skillHandler(258)!.use(f.context('CR_SPEARQUICKEN',1))
    expect(f.player.attackMotionMs).toBe(Math.max(100,Math.trunc(plain*790/1000)))
    skillHandler(258)!.use(f.context('CR_SPEARQUICKEN',10))
    expect(f.player.attackMotionMs).toBe(Math.max(100,Math.trunc(plain*700/1000)))
  })
  it('Providence cannot affect Crusader/Paladin and grants 25 percent Holy resistance to an ally',()=>{
    const f=fixed(),other={...f.player,id:'c2',job:'Wizard',statuses:{}}
    f.enc.players.push(other)
    const ctx={...f.context('CR_PROVIDENCE',5),target:other},handler=skillHandler(256)!
    expect(handler.usableOn!(f.player,f.player)).toBe(false)
    handler.use(ctx)
    expect(hasStatus(other,'Providence')).toBe(true)
  })
  it('Devotion redirects to the protector, inherits protection, and rejects self, Crusaders and level gaps',()=>{
    const f=fixed();f.player.hp=f.player.maxHp=10000
    const ally={...f.player,id:'c2',job:'Wizard',statuses:{}},handler=skillHandler(255)!
    f.enc.players.push(ally)
    expect(handler.usableOn!(f.player,f.player)).toBe(false)
    expect(handler.usableOn!(f.player,{...ally,level:f.player.level+11})).toBe(false)
    expect(handler.usableOn!(f.player,{...ally,level:f.player.level+10})).toBe(true)
    handler.use({...f.context('CR_DEVOTION',1),target:ally})
    const hp=ally.hp
    expect(hurt(f.step,f.monster,ally,100)).toBe(0)
    expect(ally.hp).toBe(hp)
    expect(f.player.hp).toBe(9900)
    skillHandler(257)!.use(f.context('CR_DEFENDER',5))
    expect(hasStatus(ally,'Defender')).toBe(true)
    skillHandler(257)!.use(f.context('CR_DEFENDER',5))
    expect(hasStatus(ally,'Defender')).toBe(false)
  })
  it('Grand Cross adds defended ATK and MATK, then ratio and double Holy adjustment for three ticks',()=>{
    const f=fixed();f.step.world=null;f.player.hp=f.player.maxHp=100000;f.player.def=f.player.def2=f.player.mdef=f.player.mdef2=0
    // Synthetic fixed-stat monster: applying Blind must not restore Poring's imported HP/defenses.
    f.monster.mobId=null
    f.monster.element='Undead';f.monster.elementLevel=1
    skillHandler(254)!.use(f.context('CR_GRANDCROSS',10))
    // First unit timer pass 100 ms after placement, then every 300 ms while the 950 ms unit lasts (skill.cpp:6766-6771).
    expect(f.enc.zones![0]).toMatchObject({nextTickAtMs:100,endsAtMs:950})
    for(const at of [100,400,700,950]){f.step.atMs=at;f.enc.nowMs=at;tickZonesAt(f.step)}
    expect(f.step.events!.filter(e=>e.kind==='skillDamage').filter(e=>e.targetId==='m1').map(e=>e.damage)).toEqual([2250,2250,2250])
    expect(f.step.events!.filter(e=>e.kind==='skillDamage').filter(e=>e.targetId==='c1').map(e=>e.damage)).toEqual([500,500,500])
  })
})
