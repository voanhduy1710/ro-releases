import {describe,expect,it} from 'vitest'
import {skillTest} from '../testkit.ts'
import {skillHandler} from '../registry.ts'
import {stepEncounter} from '../../fight/step.ts'
import {createRng} from '../../rng.ts'
import {hitChance} from '../../combat/hit.ts'
import {placeZone,tickZonesAt} from '../zones.ts'
import {tickStatusesAt,hasStatus,applyStatus} from '../../statuses/engine.ts'
import {playerFighter} from '../../engine/fighter.ts'
import './paladin.ts'
import {beginSkill} from '../pipeline.ts'

function fixed(){
  const f=skillTest({job:'Paladin',stats:{dex:150},target:{mobId:null,hp:100000,maxHp:100000,def:0,def2:0,mdef:0,mdef2:0,flee:0,element:'Neutral',size:'Medium'}})
  f.player.baseAtk=0;f.player.weapon={atk:100,level:1,type:'1hSword',element:'Neutral',refine:0}
  return f
}

function gospel(positive:number,negative=0){
  const f=skillTest({job:'Paladin',target:{mobId:null,hp:100000,maxHp:100000,def:0,def2:0}})
  const ally={...f.draft.state.characters.c1!,id:'c2',job:'Priest',statuses:{},skills:{}}
  f.draft.state.characters.c2=ally
  const fighter=playerFighter(ally,f.draft.state,f.step.data)
  fighter.hp=1
  f.enc.players.push(fighter)
  f.step.rng={next:()=>0,int:(min,max)=>max===12?positive:max===9?negative:min,chance:()=>true,state:()=>0}
  skillHandler(369)!.use({...f.context('PA_GOSPEL',10),rng:f.step.rng})
  return {...f,ally:fighter}
}
function pulse(f:ReturnType<typeof gospel>){f.step.atMs=10000;f.enc.nowMs=10000;tickStatusesAt(f.step);tickZonesAt(f.step)}

describe('Paladin reference skills',()=>{
  it('monster Shield Chain uses ATK2, without a player shield bonus (battle.cpp:4075-4076)',()=>{
    const f=fixed()
    f.monster.baseAtk=30;f.monster.atkMax=200
    f.player.def=50;f.player.def2=3;f.player.flee=0
    skillHandler(480)!.use({...f.context('PA_SHIELDCHAIN',5),caster:f.monster,target:f.player})
    // As Shield Boomerang: (30+200)*250/100 = 575, 50% DEF -> 287, player VIT DEF 3 removes 1 -> 286 per hit, 5 hits.
    expect(f.step.events!.find(e=>e.kind==='skillDamage')).toMatchObject({damage:286*5})
  })
  it('cancels the caster Gospel for no SP, even below its casting cost (battlechant.cpp:17-22)',()=>{
    const f=skillTest({job:'Paladin',stats:{dex:150},skills:{PA_GOSPEL:10}})
    const ch=f.draft.state.characters.c1!
    f.player.statuses={Gospel:{level:10,endsAtMs:100000,vals:[1]}}
    f.player.sp=0
    beginSkill(f.step,f.player,ch,{kind:'skill',skillId:369,level:10,target:'self'})
    expect(hasStatus(f.player,'Gospel')).toBe(false)
    expect(f.player.sp).toBe(0)
    expect(f.step.events!.find(e=>e.kind==='skillUsed')).toMatchObject({skillId:369,sp:0})
  })
  it('replaces enemy Gospel with the caster Gospel instead of toggling off (battlechant.cpp:28-30)',()=>{
    const f=fixed()
    f.player.statuses={Gospel:{level:1,endsAtMs:100000,vals:[0]}}
    skillHandler(369)!.use(f.context('PA_GOSPEL',10))
    expect(f.player.statuses.Gospel?.vals).toEqual([1])
    expect(f.enc.zones!.map(z=>z.skillId)).toEqual([369])
  })
  it.each([[1,800,81],[5,2000,61]])('Pressure %i ignores cell/status protection and drains current SP',(level,expected,sp)=>{
    const f=fixed(),ctx=f.context('PA_PRESSURE',level)
    f.monster.sp=101;f.monster.def=100;f.monster.mdef=100
    f.monster.statuses={Defender:{level:5,endsAtMs:10000},AutoGuard:{level:10,endsAtMs:10000,vals:[100]}}
    placeZone(f.step,{skillId:25,level:1,ownerId:f.player.id,side:'monsters',covers:'all',targetId:null,row:null,endsAtMs:10000,tickMs:null,nextTickAtMs:null,hitsLeft:null})
    skillHandler(367)!.use(ctx)
    expect(f.step.events!.find(e=>e.kind==='skillDamage')).toMatchObject({damage:expected})
    expect(f.monster.sp).toBe(sp)
  })
  it('Sacrifice replaces five normal attacks with 9-percent-max-HP damage scaled by 140 percent and pays 9 percent HP',()=>{
    const f=fixed();f.step.world=null;f.player.hp=f.player.maxHp=10000;f.player.attackDelayMs=1000;f.player.attackMotionMs=500
    skillHandler(368)!.use(f.context('PA_SACRIFICE',5))
    f.enc.next={[f.player.id]:0,[f.monster.id]:1000000}
    const result=stepEncounter(f.enc,5000,createRng(7),f.step.data)
    expect(result.events.filter(e=>e.kind==='skillDamage').filter(e=>e.targetId==='m1').map(e=>e.damage)).toEqual([1260,1260,1260,1260,1260])
    expect(result.encounter.players[0]!.hp).toBe(5500)
    expect(hasStatus(result.encounter.players[0]!,'Sacrifice')).toBe(false)
    expect(result.events.some(e=>e.kind==='attack'&&e.sourceId==='c1')).toBe(true)
  })
  it('Sacrifice is still subject to perfect dodge and pays its HP cost on that dodge',()=>{
    const f=fixed();f.step.world=null;f.player.hp=f.player.maxHp=10000;f.monster.perfectDodge=1000
    skillHandler(368)!.use(f.context('PA_SACRIFICE',1))
    f.enc.next={[f.player.id]:0,[f.monster.id]:1000000}
    const result=stepEncounter(f.enc,0,createRng(7),f.step.data)
    expect(result.encounter.monsters[0]!.hp).toBe(100000)
    expect(result.encounter.players[0]!.hp).toBe(9100)
  })
  it('Sacrifice can kill its caster after dealing damage and leaves no future action for the dead caster',()=>{
    const f=fixed()
    skillHandler(368)!.use(f.context('PA_SACRIFICE',1))
    f.player.hp=1
    f.enc.next={[f.player.id]:0,[f.monster.id]:1000000}
    const result=stepEncounter(f.enc,0,createRng(7),f.step.data,{world:f.step.world!})
    expect(result.result).toBe('playersDead')
    expect(result.encounter.players[0]!.hp).toBe(0)
    expect(result.encounter.next[f.player.id]).toBeUndefined()
    expect(result.encounter.monsters[0]!.hp).toBeLessThan(100000)
  })
  it('Shield Chain: shield base at 250%, plus max(100, rnd(100, 7*weight/100 + (lv+refine)^2)), five hits (battle.cpp:4496-4507, review H2)',()=>{
    // Buckler (weight 600) +7 at level 5: 140 per hit after the ratio and defense; bonus 42 + 144 = 186.
    for(const [pick,damage] of [['low',(140+100)*5],['high',(140+186)*5]] as const){
      const f=fixed(),ch=f.draft.state.characters.c1!
      f.draft.state.account.storage.pieces.shield={id:'shield',itemId:2104,refine:7,cards:[]}
      f.draft.state.characters.c1={...ch,equipment:{leftHand:'shield'}}
      f.player.baseAtk=30;f.monster.def=50;f.monster.def2=3
      const ctx=f.context('PA_SHIELDCHAIN',5)
      const rng=ctx.rng
      ctx.rng={...rng,int:(min:number,max:number)=>pick==='low'?min:max}
      skillHandler(480)!.use(ctx)
      expect(f.step.events!.find(e=>e.kind==='skillDamage')).toMatchObject({damage,hits:5})
    }
  })
  it('Shield Chain hits with +20 after the hit cap (battle.cpp:3314-3315, review M6)',()=>{
    const f=fixed()
    f.player.hit=1;f.monster.flee=500
    expect(hitChance(f.player,f.monster,{skill:true})).toBe(5)
    expect(hitChance(f.player,f.monster,{skill:true,afterCap:20})).toBe(25)
  })
  it.each([[24,true],[25,false]])('a Shield Chain cast against Flee 500 rolling %i hits: %s (5% floor + 20 after the cap, battle.cpp:3314-3315, review L5)',(roll,lands)=>{
    const f=fixed()
    f.player.hit=1;f.player.baseAtk=30;f.monster.flee=500;f.monster.perfectDodge=0
    const ctx=f.context('PA_SHIELDCHAIN',5)
    ctx.rng={...ctx.rng,int:(min:number,max:number)=>min===0&&max===99?roll:min}
    skillHandler(480)!.use(ctx)
    const hits=f.step.events!.filter(e=>e.kind==='skillDamage')
    expect(hits).toHaveLength(1)
    expect(hits[0]!.outcome==='miss').toBe(!lands)
    expect(hits[0]!.damage>0).toBe(lands)
  })
  it.each([[2,'Scresist',100],[3,'Incmhprate',100],[4,'Incmsprate',100],[5,'Incallstatus',20],[6,'Blessing',10],[7,'IncreaseAgi',10],[8,'Aspersio',1],[9,'Benedictio',1],[10,'Incdefrate',25],[11,'Incatkrate',100],[12,'Inchit',50]] as const)('Gospel friendly outcome %i gives reference %s level %i',(effect,name,level)=>{
    const f=gospel(effect);pulse(f)
    expect(Object.entries(f.ally.statuses).find(([key])=>key.toLowerCase()===name.toLowerCase())?.[1].level).toBe(level)
    expect(hasStatus(f.player,name)).toBe(false)
  })
  it('Gospel heals 1000 at the bottom roll and cures only statuses flagged Debuff/RemoveOnRefresh',()=>{
    const f=gospel(0);pulse(f)
    expect(f.ally.hp).toBe(1001)
    const g=gospel(1)
    g.ally.statuses={Poison:{level:1,endsAtMs:100000},JointBeat:{level:1,endsAtMs:100000}}
    pulse(g)
    // In this reference snapshot Poison has neither clearing flag; JointBeat explicitly has Debuff.
    expect(Object.keys(g.ally.statuses)).toEqual(['Poison'])
  })
  it('Gospel upkeep at level 10 costs 45 HP and 35 SP and ends its zone when unaffordable',()=>{
    const f=gospel(0),hp=f.player.hp,sp=f.player.sp
    pulse(f)
    expect(f.player.hp).toBe(hp-45)
    expect(f.player.sp).toBe(sp-35)
    f.player.sp=34
    f.step.atMs=20000;f.enc.nowMs=20000;tickStatusesAt(f.step)
    expect(hasStatus(f.player,'Gospel')).toBe(false)
    expect(f.enc.zones).toEqual([])
  })
  it.each([[0,3000],[1,1500]])('Gospel hostile damage outcome %i uses its lower reference roll',(effect,expected)=>{
    const f=gospel(0,effect);pulse(f)
    expect(f.step.events!.filter(e=>e.kind==='skillDamage').find(e=>e.targetId==='m1')).toMatchObject({damage:expected})
  })
  it.each([[2,'Curse'],[3,'Blind'],[4,'Poison'],[5,'Provoke'],[6,'Incdefrate'],[7,'Incatkrate'],[8,'Incfleerate'],[9,'Gospel']] as const)('Gospel hostile outcome %i gives %s',(effect,name)=>{
    const f=gospel(0,effect);pulse(f)
    expect(hasStatus(f.monster,name)).toBe(true)
  })
  it('Gospel status immunity prevents resisted ailments while forced support still works',()=>{
    const f=gospel(2);pulse(f)
    expect(applyStatus(f.step,f.ally,'Stun',{source:f.monster,level:1,durationMs:5000,ratePer10000:10000})).toBe(false)
  })
})
