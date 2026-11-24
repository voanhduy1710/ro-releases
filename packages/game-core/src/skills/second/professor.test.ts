import {describe,expect,it} from 'vitest'
import {skillTest} from '../testkit.ts'
import {skillHandler} from '../registry.ts'
import {magicHit,weaponHit,beginSkill} from '../pipeline.ts'
import {tickZonesAt,removeZone} from '../zones.ts'
import {hasStatus,applyStatus,statusBlocks} from '../../statuses/engine.ts'
import {statusEntry,statusHandler} from '../../statuses/registry.ts'
import {castTriggeredSkill} from '../autocast.ts'
import {hurt} from '../../fight/damage.ts'
import {hitChance} from '../../combat/hit.ts'
import {physicalDamage} from '../../combat/physical.ts'
import {STATUS} from '../../statuses/buffs.ts'
import './professor.ts'
import './sage.ts'
import './high-wizard.ts'
import '../mage.ts'

function fixed(){const f=skillTest({job:'Professor',target:{mobId:null,level:70,hp:100000,maxHp:100000,sp:1000,maxSp:1000,mdef:0,mdef2:0,def:0,def2:0,flee:0,element:'Neutral',elementLevel:1,stats:{str:1,agi:1,vit:0,int:0,dex:1,luk:1}}});f.player.matkMin=f.player.matkMax=100;return f}
function at(f:ReturnType<typeof fixed>,ms:number){f.step.atMs=ms;f.enc.nowMs=ms;tickZonesAt(f.step)}
describe('Professor reference skills',()=>{
  it.each([[1,100],[5,500]])('Health Conversion %i pays floor(max HP/10) and gains that amount times level',(level,sp)=>{
    const f=fixed();f.player.hp=1000;f.player.maxHp=1003;f.player.sp=0;f.player.maxSp=1000
    skillHandler(373)!.use({...f.context('PF_HPCONVERSION',level),target:f.player})
    expect([f.player.hp,f.player.sp]).toEqual([900,sp])
    f.player.hp=100;expect(skillHandler(373)!.usableOn!(f.player,f.player)).toBe(false)
  })
  it('Soul Change swaps player SP and caps each pool; a monster grants three percent once',()=>{
    const f=fixed();const ally={...f.player,id:'c2',sp:250,maxSp:500,statuses:{}}
    f.enc.players.push(ally);f.player.sp=80;f.player.maxSp=100
    skillHandler(374)!.use({...f.context('PF_SOULCHANGE'),target:ally})
    expect([f.player.sp,ally.sp]).toEqual([100,80])
    f.player.maxSp=1000;f.player.sp=0
    skillHandler(374)!.use(f.context('PF_SOULCHANGE'));skillHandler(374)!.use(f.context('PF_SOULCHANGE'))
    expect(f.player.sp).toBe(30);expect(f.monster.soulChanged).toBe(true)
  })
  it.each([[1,120,88],[5,200,40]])('Mind Breaker %i raises MATK and reduces soft MDEF',(level,matk,mdef2)=>{
    const f=fixed();f.monster.matkMin=f.monster.matkMax=100;f.monster.mdef2=100;f.step.rng={...f.step.rng,chance:()=>true}
    skillHandler(402)!.use({...f.context('PF_MINDBREAKER',level),rng:f.step.rng})
    const status=statusEntry(f.monster.statuses,'Mindbreaker')![1];statusHandler('Mindbreaker')!.fighter!(status,f.monster);statusHandler('Mindbreaker')!.modify!(status,f.monster)
    expect([f.monster.matkMin,f.monster.matkMax,f.monster.mdef2]).toEqual([matk,matk,mdef2])
  })
  it('Mind Breaker refuses the Undead element only, not the Undead race (battle.cpp:7780-7782, review M8)',()=>{
    const f=fixed();f.step.rng={...f.step.rng,chance:()=>true}
    f.monster.race='Undead';f.monster.element='Dark'
    skillHandler(402)!.use({...f.context('PF_MINDBREAKER',5),rng:f.step.rng})
    expect(statusEntry(f.monster.statuses,'Mindbreaker')).toBeDefined()
    const g=fixed();g.step.rng={...g.step.rng,chance:()=>true}
    g.monster.race='Demon';g.monster.element='Undead'
    skillHandler(402)!.use({...g.context('PF_MINDBREAKER',5),rng:g.step.rng})
    expect(statusEntry(g.monster.statuses,'Mindbreaker')).toBeUndefined()
  })
  it('Memorize is infinite, halves five casts and disappears after the fifth starts',()=>{
    const f=skillTest({job:'Professor',skills:{PF_MEMORIZE:1,MG_FIREBOLT:1}})
    skillHandler(403)!.use(f.context('PF_MEMORIZE'))
    expect(statusEntry(f.player.statuses,'Memorize')![1]).toMatchObject({vals:[5],endsAtMs:Number.MAX_SAFE_INTEGER})
    for(let n=0;n<5;n++){delete f.player.casting;beginSkill(f.step,f.player,f.draft.state.characters.c1!,{kind:'skill',skillId:19,level:1})}
    expect(hasStatus(f.player,'Memorize')).toBe(false)
    expect(f.step.events!.filter(e=>e.kind==='castStart').map(e=>e.castMs)).toEqual(Array(5).fill(347))
  })
  it('Fog Wall reduces skills by 25 percent, ordinary ranged weapons by 75 percent, and not melee normals',()=>{
    const f=fixed();f.step.world=null;skillHandler(404)!.use(f.context('PF_FOGWALL'))
    expect(hurt(f.step,f.monster,f.player,100,{sourceId:f.monster.id,amount:100,kind:'magic',ranged:true,skillId:19,blocked:false})).toBe(75)
    expect(hurt(f.step,f.monster,f.player,100,{sourceId:f.monster.id,amount:100,kind:'weapon',ranged:true,skillId:null,blocked:false})).toBe(25)
    expect(hurt(f.step,f.monster,f.player,100,{sourceId:f.monster.id,amount:100,kind:'weapon',ranged:false,skillId:null,blocked:false})).toBe(100)
  })
  it('Fog Wall adds a 50-point penalty to ranged normal hit chance, while skills retain theirs',()=>{
    const f=fixed();f.monster.hit=100;f.player.flee=100;f.monster.attackRangeCells=9;f.player.statuses={Fogwall:{level:1,endsAtMs:10000}}
    expect(hitChance(f.monster,f.player)).toBe(30);expect(hitChance(f.monster,f.player,{skill:true})).toBe(80)
  })
  it('Fog Wall fails a targeted cast at roll 74 before payment, but permits roll 75',()=>{
    const f=skillTest({job:'Professor',skills:{MG_FIREBOLT:1},target:{mobId:null,hp:100000,maxHp:100000}})
    f.monster.statuses={Fogwall:{level:1,endsAtMs:10000}};f.player.stats.dex=150
    const sp=f.player.sp;f.step.rng={...f.step.rng,int:()=>74}
    beginSkill(f.step,f.player,f.draft.state.characters.c1!,{kind:'skill',skillId:19,level:1});expect(f.player.sp).toBe(sp)
    f.step.rng={...f.step.rng,int:()=>75};beginSkill(f.step,f.player,f.draft.state.characters.c1!,{kind:'skill',skillId:19,level:1});expect(f.player.sp).toBe(sp-12)
  })
  it('Fog Wall blinds enemies, doubles its lifetime over Deluge and leaves monster Blind for thirty seconds',()=>{
    const f=fixed();f.step.world=null;f.step.rng={...f.step.rng,chance:()=>true}
    skillHandler(286)!.use(f.context('SA_DELUGE',1));skillHandler(404)!.use({...f.context('PF_FOGWALL'),rng:f.step.rng})
    const zone=f.enc.zones!.find(z=>z.skillId===404)!
    expect(zone.endsAtMs).toBe(40000);expect(hasStatus(f.monster,'Blind')).toBe(true)
    f.step.atMs=5000;removeZone(f.step,zone.id,'removed')
    expect(statusEntry(f.monster.statuses,'Blind')![1].endsAtMs).toBe(35000)
  })
  it('Spider Web halves Flee, binds eight seconds, doubles Fire damage and is consumed by it',()=>{
    const f=fixed();f.monster.flee=101
    skillHandler(405)!.use(f.context('PF_SPIDERWEB'))
    const status=statusEntry(f.monster.statuses,'Spiderweb')![1];statusHandler('Spiderweb')!.modify!(status,f.monster)
    expect(f.monster.flee).toBe(51);expect(status.endsAtMs).toBe(8000)
    magicHit(f.context('MG_FIREBOLT'),f.monster,{ratioPercent:100})
    expect(f.step.events!.find(e=>e.kind==='skillDamage')).toMatchObject({damage:200})
    expect(hasStatus(f.monster,'Spiderweb')).toBe(false)
  })
  it('Spider Web supports three units with PvM durations 8/16/8 seconds, consuming the oldest expiry first',()=>{
    const f=fixed();for(let n=0;n<4;n++)skillHandler(405)!.use(f.context('PF_SPIDERWEB'))
    expect(f.enc.zones!.map(z=>z.endsAtMs)).toEqual([8000,16000,8000])
    magicHit(f.context('MG_FIREBOLT'),f.monster,{ratioPercent:100});expect(f.enc.zones!.map(z=>z.endsAtMs)).toEqual([16000,8000])
    magicHit(f.context('MG_FIREBOLT'),f.monster,{ratioPercent:100});magicHit(f.context('MG_FIREBOLT'),f.monster,{ratioPercent:100})
    expect(hasStatus(f.monster,'Spiderweb')).toBe(false)
  })
  it.each([[1,39,true],[1,40,false],[5,79,true],[5,80,false]])('Double Casting %i checks roll %i against its reference chance',(level,roll,triggers)=>{
    const f=fixed();f.step.world=null;skillHandler(482)!.use(f.context('PF_DOUBLECASTING',level));f.step.rng={...f.step.rng,int:()=>roll}
    const sp=f.player.sp;magicHit({...f.context('MG_FIREBOLT',3),rng:f.step.rng},f.monster,{ratioPercent:100})
    if(triggers)at(f,f.player.attackMotionMs)
    expect(f.step.events!.filter(e=>e.kind==='skillDamage').map(e=>e.damage)).toEqual(triggers?[300,300]:[300]);expect(f.player.sp).toBe(sp)
    expect(f.enc.zones ?? []).toEqual([])
  })
  it('Gravitation channel conditional states block items only on the owner',()=>{
    const f=fixed();f.step.world=null;skillHandler(484)!.use(f.context('HW_GRAVITATION',1))
    expect(statusBlocks(f.player,f.step.data,'NoConsumeItem')).toBe(true)
    expect(statusBlocks(f.monster,f.step.data,'NoConsumeItem')).toBe(false)
  })
  it('one Web doubles the primary Fire pass, then is absent for the Magnum after-effect without mutating pure math inputs',()=>{
    const f=fixed();f.player.baseAtk=0;f.player.stats.dex=150;f.player.weapon={atk:100,level:1,type:'1hSword',element:'Fire',refine:0};f.player.statuses={[STATUS.weaponElement]:{level:1,endsAtMs:10000}}
    skillHandler(405)!.use(f.context('PF_SPIDERWEB'))
    const before=JSON.stringify(f.monster.statuses)
    expect(physicalDamage(f.player,f.monster,{critical:false},f.step.rng,f.step.data)).toBe(220)
    expect(JSON.stringify(f.monster.statuses)).toBe(before)
  })
  it('two Fire element passes consume two of three Web units',()=>{
    const f=fixed();f.player.baseAtk=0;f.player.stats.dex=150;f.player.weapon={atk:100,level:1,type:'1hSword',element:'Fire',refine:0};f.player.statuses={[STATUS.weaponElement]:{level:1,endsAtMs:10000}}
    for(let n=0;n<3;n++)skillHandler(405)!.use(f.context('PF_SPIDERWEB'))
    weaponHit(f.context('SM_BASH'),f.monster,{ratioPercent:100})
    expect(f.step.events!.find(e=>e.kind==='skillDamage')).toMatchObject({damage:240})
    expect(f.enc.zones).toHaveLength(1)
  })
  it('a zero-motion caster repeats a bolt at the same game time without recursion',()=>{
    const f=fixed();f.step.world=null;f.player.attackMotionMs=0;f.step.rng={...f.step.rng,int:()=>0}
    skillHandler(482)!.use(f.context('PF_DOUBLECASTING',5));magicHit({...f.context('MG_FIREBOLT'),rng:f.step.rng},f.monster,{ratioPercent:100})
    expect(f.step.events!.filter(e=>e.kind==='skillDamage').map(e=>[e.atMs,e.damage])).toEqual([[0,100],[0,100]])
  })
})
