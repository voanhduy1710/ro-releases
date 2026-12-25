import {describe,expect,it} from 'vitest'
import {skillTest} from '../testkit.ts'
import {skillHandler} from '../registry.ts'
import {magicHit,beginSkill,castMsOf} from '../pipeline.ts'
import {hasStatus} from '../../statuses/engine.ts'
import {computeDerived} from '../../derive/derived.ts'
import {hurt,fixedHit} from '../../fight/damage.ts'
import {tickZonesAt,placeZone} from '../zones.ts'
import {canAttack} from '../../fight/targeting.ts'
import {statusHandler} from '../../statuses/registry.ts'
import '../mage.ts'
import './high-wizard.ts'
import './wizard.ts'

function fixed(){const f=skillTest({job:'High_Wizard',target:{mobId:null,level:70,hp:100000,maxHp:100000,mdef:0,mdef2:0,def:0,def2:0,flee:0,element:'Ghost',elementLevel:1,size:'Medium',stats:{str:1,agi:1,vit:0,int:0,dex:1,luk:0}}});f.player.matkMin=f.player.matkMax=100;return f}
function at(f:ReturnType<typeof fixed>,ms:number){f.step.atMs=ms;f.enc.nowMs=ms;tickZonesAt(f.step)}
describe('High Wizard reference skills',()=>{
  it.each([[1,2],[10,20]])('Soul Drain %i adds %i percent max SP before equipment percentages',(level,percent)=>{
    const f=skillTest({job:'High_Wizard',skills:{HW_SOULDRAIN:level}}),ch=f.draft.state.characters.c1!,state=f.draft.state
    const plain=computeDerived({...ch,skills:{}},state,f.step.data),drain=computeDerived(ch,state,f.step.data)
    expect(drain.maxSp).toBe(Math.trunc(plain.maxSp*(100+percent)/100))
  })
  it.each([[1,77],[10,171]])('Soul Drain %i restores floor(target level * (95+15*level)/100) on a targeted magic kill',(level,sp)=>{
    const f=fixed();f.player.skills={364:level};f.player.maxSp=1000;f.player.sp=0;f.monster.hp=1
    magicHit(f.context('MG_FIREBOLT'),f.monster,{ratioPercent:100})
    expect(f.player.sp).toBe(sp)
    magicHit(f.context('MG_FIREBOLT'),f.monster,{ratioPercent:100});expect(f.player.sp).toBe(sp)
  })
  it('Soul Drain rejects ground and self spells but accepts Napalm Vulcan splash kills',()=>{
    const f=fixed();f.player.skills={364:10};f.player.maxSp=1000;f.player.sp=0
    for(const name of ['WZ_STORMGUST','WZ_FROSTNOVA']){f.monster.hp=1;magicHit(f.context(name),f.monster,{ratioPercent:100});expect(f.player.sp).toBe(0)}
    f.monster.hp=1;magicHit(f.context('HW_NAPALMVULCAN'),f.monster,{ratioPercent:125});expect(f.player.sp).toBe(171)
  })
  it('Stave Crasher uses MATK, weapon size, DEF, refine and weapon then Neutral elements',()=>{
    const f=fixed();f.monster.element='Earth';f.monster.size='Large';f.monster.def=50;f.monster.def2=5
    f.player.weapon={atk:999,level:1,type:'Dagger',element:'Fire',refine:0};f.player.baseAtk=999
    f.player.bonuses={untranslated:[],refine:{weaponAtk:10,weaponOverRefine:0,leftWeaponAtk:0,leftWeaponOverRefine:0,armorDef:0}}
    f.step.rng={...f.step.rng,int:(min)=>min}
    skillHandler(365)!.use({...f.context('HW_MAGICCRASHER'),rng:f.step.rng})
    expect(f.step.events!.find(e=>e.kind==='skillDamage')).toMatchObject({damage:45})
  })
  it.each([[1,125],[5,625]])('Napalm Vulcan %i uses 125 percent per hit',(level,damage)=>{
    const f=fixed();f.monster.element='Water';f.step.rng={...f.step.rng,chance:()=>false}
    skillHandler(400)!.use({...f.context('HW_NAPALMVULCAN',level),rng:f.step.rng})
    expect(f.step.events!.find(e=>e.kind==='skillDamage')).toMatchObject({damage,hits:level})
  })
  it('Napalm Vulcan divides MATK before its ratio across the whole enemy group',()=>{
    const f=fixed();f.monster.element='Water';f.enc.monsters.push({...f.monster,id:'m2',statuses:{}});f.step.rng={...f.step.rng,chance:()=>false}
    skillHandler(400)!.use({...f.context('HW_NAPALMVULCAN',5),rng:f.step.rng})
    expect(f.step.events!.filter(e=>e.kind==='skillDamage').map(e=>e.damage)).toEqual([310,310])
  })
  it('Ganbantein is passed over while no monster has a ground effect down',()=>{
    const f=skillTest({job:'High_Wizard',skills:{HW_GANBANTEIN:1}}),usable=()=>skillHandler(483)!.usableOn!(f.player,f.monster,f.enc)
    expect(usable()).toBe(false)
    f.enc.zones=[{id:'z1',skillId:12,level:1,ownerId:f.player.id,side:'party',covers:'one',targetId:null,row:null,endsAtMs:9000,tickMs:null,nextTickAtMs:null,hitsLeft:null}]
    expect(usable()).toBe(false)
    f.enc.zones=[{...f.enc.zones[0]!,ownerId:f.monster.id}]
    expect(usable()).toBe(true)
  })
  it('Ganbantein removes the oldest hostile terrain zone at an 80-percent boundary and refunds failed gems',()=>{
    const f=fixed();const make=(skillId:number,side:'party'|'monsters',ownerId=f.player.id)=>placeZone(f.step,{skillId,level:1,ownerId,side,covers:'all',targetId:null,row:null,endsAtMs:10000,tickMs:null,nextTickAtMs:null,hitsLeft:null})
    make(12,'party');const oldest=make(89,'party',f.monster.id)!;const later=make(85,'party',f.monster.id)!
    f.step.rng={...f.step.rng,int:()=>79};skillHandler(483)!.use({...f.context('HW_GANBANTEIN'),rng:f.step.rng})
    expect(f.enc.zones!.map(z=>z.id)).not.toContain(oldest.id);expect(f.enc.zones!.map(z=>z.id)).toContain(later.id)
    const refunded:number[]=[];f.step.rng={...f.step.rng,int:()=>80};skillHandler(483)!.use({...f.context('HW_GANBANTEIN'),rng:f.step.rng,refundItem:id=>refunded.push(id)})
    expect(refunded).toEqual([715,717]);expect(f.enc.zones!.map(z=>z.id)).toContain(later.id)
  })
  it.each([[1,400,5000],[5,1200,9000]])('Gravitation %i deals fixed damage every second, slows enemies, and ends its channel',(level,damage,duration)=>{
    const f=fixed();f.step.world=null;f.monster.statuses={EnergyCoat:{level:1,endsAtMs:100000}}
    skillHandler(484)!.use(f.context('HW_GRAVITATION',level))
    expect(canAttack(f.player,f.step.data)).toBe(false)
    expect(statusHandler('Gravitation')!.aspdRate!(f.monster.statuses.Gravitation!)).toEqual({add:50*level})
    // First unit timer pass 100 ms after placement, then every second; a pulse due on the end does not land (skill.cpp:6766-6771, 12217-12218).
    for(let ms=100;ms<duration;ms+=1000)at(f,ms)
    at(f,duration)
    expect(f.step.events!.filter(e=>e.kind==='skillDamage').map(e=>e.damage)).toEqual(Array(duration/1000).fill(damage))
    expect(hasStatus(f.player,'Gravitation')).toBe(false);expect(hasStatus(f.monster,'Gravitation')).toBe(false)
  })
  it('taking HP damage ends the Gravitation channel and removes its zone',()=>{
    const f=fixed();f.step.world=null;skillHandler(484)!.use(f.context('HW_GRAVITATION',5))
    hurt(f.step,f.monster,f.player,1)
    expect(hasStatus(f.player,'Gravitation')).toBe(false);expect(f.enc.zones).toEqual([])
  })
  it('a blocked hit keeps the channel, while fixed HP damage ends it',()=>{
    const f=fixed();f.step.world=null;skillHandler(484)!.use(f.context('HW_GRAVITATION',5))
    placeZone(f.step,{skillId:12,level:1,ownerId:f.player.id,side:'party',covers:'one',targetId:f.player.id,row:null,endsAtMs:10000,tickMs:null,nextTickAtMs:null,hitsLeft:3})
    expect(hurt(f.step,f.monster,f.player,100)).toBe(0)
    expect(hasStatus(f.player,'Gravitation')).toBe(true)
    fixedHit(f.step,f.monster,f.player,1,256)
    expect(hasStatus(f.player,'Gravitation')).toBe(false)
  })
  it('Gravitation slows a real monster by its reference ASPD rate and restores it on removal',()=>{
    const f=skillTest({job:'High_Wizard',target:1063}),before=f.monster.attackDelayMs
    skillHandler(484)!.use(f.context('HW_GRAVITATION',5))
    expect(f.monster.attackDelayMs).toBe(Math.trunc(before*1250/1000))
    hurt(f.step,f.monster,f.player,1)
    expect(f.monster.attackDelayMs).toBe(before)
  })
  it('Mystical Amplification ignores DEX and general item cast bonuses but retains per-skill bonuses',()=>{
    const f=fixed();f.player.stats.dex=150
    f.player.bonuses={untranslated:[],main:{keyed:{castTimePercent:{All:-100,366:-10}}}}
    expect(castMsOf(f.player,f.step.data.skill(366)!,10)).toBe(630)
  })
  it.each([1,10])('Magic Power %i activates at the next offensive magic cast and ends at the following one',level=>{
    const f=skillTest({job:'High_Wizard',skills:{HW_MAGICPOWER:level,MG_FIREBOLT:1,MG_SIGHT:1}})
    const min=f.player.matkMin,max=f.player.matkMax
    skillHandler(366)!.use(f.context('HW_MAGICPOWER',level))
    expect([f.player.matkMin,f.player.matkMax]).toEqual([min,max])
    const character=f.draft.state.characters.c1!
    beginSkill(f.step,f.player,character,{kind:'skill',skillId:10,level:1})
    expect([f.player.matkMin,f.player.matkMax]).toEqual([min,max])
    beginSkill(f.step,f.player,character,{kind:'skill',skillId:19,level:1})
    expect([f.player.matkMin,f.player.matkMax]).toEqual([min+Math.trunc(min*5*level/100),max+Math.trunc(max*5*level/100)])
    delete f.player.casting
    beginSkill(f.step,f.player,character,{kind:'skill',skillId:19,level:1})
    expect(hasStatus(f.player,'Magicpower')).toBe(false)
    expect([f.player.matkMin,f.player.matkMax]).toEqual([min,max])
  })
})
