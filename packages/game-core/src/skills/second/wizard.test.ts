import {tuning} from '../../tuning.ts'
import {describe,expect,it} from 'vitest'
import {skillTest} from '../testkit.ts'
import {skillHandler,hasSkillHandler} from '../registry.ts'
import {tickZonesAt,placeZone,removeZone} from '../zones.ts'
import {tickStatusesAt,hasStatus} from '../../statuses/engine.ts'
import {endStatuses} from '../../fight/status-changes.ts'
import './wizard.ts'

function fixed(){const f=skillTest({job:'Wizard',target:{mobId:null,level:70,hp:100000,maxHp:100000,mdef:0,mdef2:0,element:'Neutral',stats:{str:1,agi:1,vit:0,int:0,dex:1,luk:0}}});f.player.matkMin=f.player.matkMax=100;return f}
function at(f:ReturnType<typeof fixed>,ms:number){f.step.atMs=ms;f.enc.nowMs=ms;tickZonesAt(f.step)}
describe('Wizard reference skills',()=>{
  it.each([[1,210,3],[10,840,12]])('Fire Pillar %i includes its reference constant and player hit split',(level,damage,hits)=>{
    const f=fixed();f.monster.mdef=100
    skillHandler(80)!.use(f.context('WZ_FIREPILLAR',level));at(f,1000)
    expect(f.step.events!.find(e=>e.kind==='skillDamage')).toMatchObject({damage,hits})
    expect(f.enc.zones).toEqual([])
  })
  it('Fire Pillar arms after tuning.trapArmMs and lasts its imported Duration1',()=>{
    const f=fixed()
    skillHandler(80)!.use(f.context('WZ_FIREPILLAR',1))
    expect(f.enc.zones![0]).toMatchObject({tickMs:tuning.trapArmMs,nextTickAtMs:tuning.trapArmMs,endsAtMs:f.step.data.skill(80)!.duration1[0]})
  })
  it('Fire Pillar adds its 600ms level-one walk delay to an approaching melee enemy',()=>{
    const f=fixed();f.monster.mobId=1063;f.enc.engageCells=15;f.enc.next[f.monster.id]=3000
    skillHandler(80)!.use(f.context('WZ_FIREPILLAR',1));at(f,1000)
    expect(f.enc.next[f.monster.id]).toBe(3600)
  })
  it.each([[1,120],[10,300]])('Sightrasher %i requires and consumes Sight',(level,damage)=>{
    const f=fixed();f.step.world=null
    const handler=skillHandler(81)!
    expect(handler.usableOn!(f.player,f.monster)).toBe(false)
    f.player.statuses={Sight:{level:1,endsAtMs:10000}}
    handler.use(f.context('WZ_SIGHTRASHER',level))
    expect(hasStatus(f.player,'Sight')).toBe(false)
    expect(f.step.events!.find(e=>e.kind==='skillDamage')).toMatchObject({damage})
  })
  it('Meteor Storm 10 drops seven meteors at 700 + 1000(i-1) ms with five hits each (skill.cpp:12436-12437)',()=>{
    const f=fixed();f.step.rng={...f.step.rng,chance:()=>false}
    skillHandler(83)!.use({...f.context('WZ_METEOR',10),rng:f.step.rng})
    for(let ms=700;ms<=7000;ms+=100)at(f,ms)
    const meteors=f.step.events!.filter(e=>e.kind==='skillDamage')
    expect(meteors.map(e=>e.damage)).toEqual(Array(7).fill(500))
    expect(meteors.map(e=>e.atMs)).toEqual([700,1700,2700,3700,4700,5700,6700])
    expect(f.enc.zones).toEqual([])
  })
  it('Jupitel Thunder 10 hits twelve times after 150ms, and Land Protector does not cancel that direct hit',()=>{
    const f=fixed(),land=f.step.data.skillByName('SA_LANDPROTECTOR')!
    placeZone(f.step,{skillId:land.id,level:1,ownerId:f.player.id,side:'both',covers:'all',targetId:null,row:null,endsAtMs:10000,tickMs:null,nextTickAtMs:null,hitsLeft:null})
    skillHandler(84)!.use(f.context('WZ_JUPITEL',10))
    expect(f.step.events!.some(e=>e.kind==='skillDamage')).toBe(false)
    at(f,150)
    expect(f.step.events!.find(e=>e.kind==='skillDamage')).toMatchObject({damage:1200,hits:12,atMs:150})
  })
  it('Vermilion 10 lands four 1250ms waves from the first unit-timer pass, ten displayed hits and 280 percent each (skill.cpp:6766-6771, review H4)',()=>{
    const f=fixed();f.player.matkMin=f.player.matkMax=101;f.step.rng={...f.step.rng,chance:()=>false}
    skillHandler(85)!.use({...f.context('WZ_VERMILION',10),rng:f.step.rng})
    for(const ms of [100,1350,2600,3850,4000])at(f,ms)
    const waves=f.step.events!.filter(e=>e.kind==='skillDamage')
    expect(waves.map(e=>e.atMs)).toEqual([100,1350,2600,3850])
    expect(waves.map(e=>e.damage)).toEqual([280,280,280,280])
    expect(waves.map(e=>e.hits)).toEqual([10,10,10,10])
  })
  it.each([[1,1,130],[5,25,250]])('Water Ball %i uses its layout count and 150ms projectile spacing',(level,count,damage)=>{
    const f=fixed();skillHandler(86)!.use(f.context('WZ_WATERBALL',level))
    for(let ms=150;ms<=count*150;ms+=150)at(f,ms)
    expect(f.step.events!.filter(e=>e.kind==='skillDamage').map(e=>e.damage)).toEqual(Array(count).fill(damage))
    expect(f.enc.zones).toEqual([])
    expect(f.enc.next[f.player.id]).toBeGreaterThanOrEqual(count*150+f.player.attackMotionMs)
  })
  it.each([[1,73],[10,133]])('Frost Nova %i uses integer two-thirds MATK ratio',(level,damage)=>{
    const f=fixed();f.step.rng={...f.step.rng,chance:()=>false}
    skillHandler(88)!.use({...f.context('WZ_FROSTNOVA',level),rng:f.step.rng})
    expect(f.step.events!.find(e=>e.kind==='skillDamage')).toMatchObject({damage})
    f.step.events=[];f.monster.statuses={Freeze:{level:1,endsAtMs:10000}}
    skillHandler(88)!.use(f.context('WZ_FROSTNOVA',level))
    expect(f.step.events!.some(e=>e.kind==='skillDamage')).toBe(false)
  })
  it('Storm Gust 10 has ten 500-percent hits when the target is immune to Freeze',()=>{
    const f=fixed();f.monster.race='Undead'
    skillHandler(89)!.use(f.context('WZ_STORMGUST',10))
    for(let ms=450;ms<=4500;ms+=450)at(f,ms)
    expect(f.step.events!.filter(e=>e.kind==='skillDamage').map(e=>e.damage)).toEqual(Array(10).fill(500))
  })
  it('Storm Gust freezes on the third hit and does not hit an already frozen target',()=>{
    const f=fixed();skillHandler(89)!.use(f.context('WZ_STORMGUST',1))
    for(const ms of [450,900,1350,1800])at(f,ms)
    expect(f.step.events!.filter(e=>e.kind==='skillDamage').map(e=>e.damage)).toEqual([140,140,140])
    expect(hasStatus(f.monster,'Freeze')).toBe(true)
    expect(f.monster.stormGustHits).toBe(0)
  })
  it('Storm Gust counters carry across casts, and NoOverlap shares its per-target pulse window',()=>{
    const f=fixed();skillHandler(89)!.use(f.context('WZ_STORMGUST',1));at(f,450)
    expect(f.monster.stormGustHits).toBe(1)
    removeZone(f.step,f.enc.zones![0]!.id,'removed')
    skillHandler(89)!.use(f.context('WZ_STORMGUST',1));at(f,900);at(f,1350)
    expect(hasStatus(f.monster,'Freeze')).toBe(true)
    const g=fixed();skillHandler(89)!.use(g.context('WZ_STORMGUST',1));skillHandler(89)!.use(g.context('WZ_STORMGUST',1));at(g,450)
    expect(g.step.events!.filter(e=>e.kind==='skillDamage')).toHaveLength(1)
  })
  it('Earth Spike 5 and Heaven Drive 5 use five 100-percent hits; the latter is a 100ms ground burst',()=>{
    const f=fixed();skillHandler(90)!.use(f.context('WZ_EARTHSPIKE',5))
    skillHandler(91)!.use(f.context('WZ_HEAVENDRIVE',5));at(f,100)
    expect(f.step.events!.filter(e=>e.kind==='skillDamage').map(e=>e.damage)).toEqual([500,500])
  })
  it('Quagmire 5 subtracts 50 monster AGI/DEX and restores them when its zone ends',()=>{
    const f=skillTest({job:'Wizard',target:1039})
    expect([f.monster.stats.agi,f.monster.stats.dex]).toEqual([152,120])
    skillHandler(92)!.use(f.context('WZ_QUAGMIRE',5))
    expect([f.monster.stats.agi,f.monster.stats.dex]).toEqual([102,70])
    removeZone(f.step,f.enc.zones![0]!.id,'removed')
    expect([f.monster.stats.agi,f.monster.stats.dex]).toEqual([152,120])
  })
  it('Sight Blaster checks every 20ms and triggers once an enemy reaches its one-cell radius',()=>{
    const f=fixed();f.step.world=null;f.monster.mobId=1063;f.enc.engageCells=9
    skillHandler(1006)!.use(f.context('WZ_SIGHTBLASTER'))
    f.step.atMs=20;f.enc.nowMs=20;tickStatusesAt(f.step)
    expect(f.step.events!.some(e=>e.kind==='skillDamage')).toBe(false)
    f.step.atMs=1600;f.enc.nowMs=1600;tickStatusesAt(f.step)
    expect(f.step.events!.find(e=>e.kind==='skillDamage')).toMatchObject({damage:100})
    expect(hasStatus(f.player,'SightBlaster')).toBe(false)
  })
  it('leaves Ice Wall and Estimation excluded',()=>{expect(hasSkillHandler(87)).toBe(false);expect(hasSkillHandler(93)).toBe(false)})
})
