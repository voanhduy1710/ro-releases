import {describe,expect,it} from 'vitest'
import {skillTest} from '../testkit.ts'
import {skillHandler} from '../registry.ts'
import {tickStatusesAt,hasStatus} from '../../statuses/engine.ts'
import {tickZonesAt} from '../zones.ts'
import {hurt} from '../../fight/damage.ts'
import {aimOf,beginSkill,finishCast} from '../pipeline.ts'
import '../mage.ts'

function fixed(){const f=skillTest({job:'Mage',target:{mobId:null,level:70,hp:100000,maxHp:100000,mdef:0,mdef2:0,element:'Neutral',stats:{str:1,agi:1,vit:0,int:0,dex:1,luk:0}}});f.player.matkMin=f.player.matkMax=100;return f}
describe('Mage first-job carry-over',()=>{
  it('Sight reveals a hidden enemy at its reference 20ms check',()=>{
    const f=fixed();f.monster.statuses={Hiding:{level:1,endsAtMs:10000}}
    skillHandler(10)!.use(f.context('MG_SIGHT'))
    expect(hasStatus(f.monster,'Hiding')).toBe(true)
    f.step.atMs=20;f.enc.nowMs=20;tickStatusesAt(f.step)
    expect(hasStatus(f.monster,'Hiding')).toBe(false)
  })
  it('Safety Wall 10 defaults to its caster and blocks exactly eleven short hits',()=>{
    const f=fixed(),ctx=f.context('MG_SAFETYWALL',10)
    expect(aimOf(ctx.skill,{kind:'skill',skillId:12,level:10})).toBe('self')
    skillHandler(12)!.use({...ctx,target:f.player})
    const hp=f.player.hp
    for(let hit=0;hit<11;hit++)expect(hurt(f.step,f.monster,f.player,1)).toBe(0)
    expect(hurt(f.step,f.monster,f.player,1)).toBe(1)
    expect(f.player.hp).toBe(hp-1)
  })
  it.each([[1,110,3800],[10,200,6500]])('Frost Diver %i damage and raw freeze chance',(level,expected,chance)=>{
    const f=fixed();let rate=0
    f.step.rng={next:()=>0,int:(min)=>min,chance:r=>{rate=r;return true},state:()=>0}
    skillHandler(15)!.use({...f.context('MG_FROSTDIVER',level),rng:f.step.rng})
    expect(f.step.events!.find(e=>e.kind==='skillDamage')).toMatchObject({damage:expected})
    expect(rate).toBe(chance)
    expect(hasStatus(f.monster,'Freeze')).toBe(true)
  })
  it('Stone Curse uses five seconds of wait and fifteen of stone within the twenty-second total',()=>{
    const f=fixed();f.step.rng={next:()=>0,int:()=>0,chance:()=>true,state:()=>0}
    skillHandler(16)!.use({...f.context('MG_STONECURSE',10),rng:f.step.rng})
    expect(f.monster.statuses.StoneWait).toMatchObject({endsAtMs:5000,vals:[15000]})
    f.step.atMs=5000;f.enc.nowMs=5000;tickStatusesAt(f.step)
    expect(f.monster.statuses.Stone).toMatchObject({endsAtMs:20000})
  })
  it('failed Stone Curse 6+ returns its consumed Red Gemstone through the cast context',()=>{
    const f=fixed();f.monster.race='Undead'
    const refunded:number[]=[]
    skillHandler(16)!.use({...f.context('MG_STONECURSE',10),refundItem:(id,amount)=>refunded.push(id,amount)})
    expect(refunded).toEqual([716,1])
  })
  it('the paid cast pipeline refunds a failed level-10 Stone Curse gemstone while retaining the SP cost',()=>{
    const f=fixed();f.monster.race='Undead'
    const character={...f.draft.state.characters.c1!,skills:{16:10},carried:{716:1}}
    f.draft.state.characters.c1=character
    const sp=f.player.sp
    beginSkill(f.step,f.player,character,{kind:'skill',skillId:16,level:10})
    if(f.player.casting!==undefined){f.step.atMs=f.enc.next[f.player.id]!;f.enc.nowMs=f.step.atMs;finishCast(f.step,f.player,character)}
    expect(f.draft.state.characters.c1!.carried[716]).toBe(1)
    expect(f.player.sp).toBeLessThan(sp)
  })
  it('Fire Wall 1 deals five 50-percent hits to an approaching melee enemy and delays it by ten cells',()=>{
    const f=fixed();f.monster.mobId=1063;f.enc.engageCells=9;f.enc.next[f.monster.id]=2000
    skillHandler(18)!.use(f.context('MG_FIREWALL',1))
    for(const at of [20,40,60,80,100]){f.step.atMs=at;f.enc.nowMs=at;tickZonesAt(f.step)}
    expect(f.step.events!.filter(e=>e.kind==='skillDamage').map(e=>e.damage)).toEqual([50,50,50,50,50])
    expect(f.enc.next[f.monster.id]).toBe(4000)
    expect(f.enc.zones).toEqual([])
  })
  it.each(['Undead','Fire'] as const)('Fire Wall bursts all five hits on the %s element without movement delay (skill.cpp:2966-2970)',element=>{
    const f=fixed();f.monster.element=element;f.enc.engageCells=9;f.enc.next[f.monster.id]=2000
    skillHandler(18)!.use(f.context('MG_FIREWALL',1))
    expect(f.step.events!.filter(e=>e.kind==='skillDamage')).toHaveLength(5)
    expect(f.enc.next[f.monster.id]).toBe(2000)
  })
  it('Fire Wall pushes an Undead-race monster of another element back like any other (undead_detect_type 0)',()=>{
    const f=fixed();f.monster.race='Undead';f.monster.mobId=1063;f.enc.engageCells=9;f.enc.next[f.monster.id]=2000
    skillHandler(18)!.use(f.context('MG_FIREWALL',1))
    for(const at of [20,40,60,80,100]){f.step.atMs=at;f.enc.nowMs=at;tickZonesAt(f.step)}
    expect(f.enc.next[f.monster.id]).toBe(4000)
  })
  it.each([[100,97,71],[20,19,95],[0,0,95]])('Energy Coat at %i SP uses the reference tier and SP cost',(sp,left,damage)=>{
    const f=fixed();f.step.world=null;f.player.sp=sp;f.player.maxSp=100
    skillHandler(157)!.use(f.context('MG_ENERGYCOAT'))
    expect(hurt(f.step,f.monster,f.player,101)).toBe(damage)
    expect(f.player.sp).toBe(left)
    expect(hurt(f.step,f.monster,f.player,101,{sourceId:'m1',amount:101,kind:'magic',ranged:false,skillId:19,blocked:false})).toBe(101)
  })
  it('Thunderstorm is a single ground burst at its 100ms duration with the imported ten-hit count',()=>{
    const f=fixed();skillHandler(21)!.use(f.context('MG_THUNDERSTORM',10))
    expect(f.step.events!.some(e=>e.kind==='skillDamage')).toBe(false)
    f.step.atMs=100;f.enc.nowMs=100;tickZonesAt(f.step)
    expect(f.step.events!.find(e=>e.kind==='skillDamage')).toMatchObject({damage:800,hits:10})
  })
})
