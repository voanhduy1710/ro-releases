import { describe, expect, it } from 'vitest'
import { statusFight } from '../statuses/test-kit.ts'
import { placeZone, registerZone, nextZoneAt, tickZonesAt, zonesCovering, knockBack, type Zone } from './zones.ts'
import { alliesInArea, rowOf } from './area.ts'
import { canBeTargeted, reveal } from './hiding.ts'
import { hurt } from '../fight/damage.ts'
import { monsterOf } from '../fight/test-kit.ts'
import { stepEncounter } from '../fight/step.ts'
import { deepFreeze } from '../fight/test-kit.ts'
import { pickTarget } from '../fight/targeting.ts'

function setup(name='WZ_STORMGUST') {
  const f=statusFight()
  const skill=f.step.data.skillByName(name)!
  const zone:Omit<Zone,'id'>={skillId:skill.id,level:1,ownerId:f.player.id,side:'monsters',covers:'all',targetId:null,row:null,endsAtMs:5000,tickMs:1000,nextTickAtMs:1000,hitsLeft:null}
  return {...f,skill,zone}
}

describe('abstract fight areas and zone scheduling',()=>{
  it('uses the stage-4 three-cell row split and ally one/row/party radii',()=>{
    const f=setup()
    const back={...f.player,id:'c2',attackRangeCells:5},front={...f.player,id:'c3',attackRangeCells:3}
    f.enc.players.push(back,front)
    expect(rowOf(front)).toBe('front');expect(rowOf(back)).toBe('back')
    expect(alliesInArea(f.enc,f.player,0).map(p=>p.id)).toEqual([f.player.id])
    expect(alliesInArea(f.enc,f.player,1).map(p=>p.id)).toEqual([f.player.id,'c3'])
    expect(alliesInArea(f.enc,f.player,2)).toHaveLength(3)
  })
  it('hits all current enemies each tick; a joiner receives only later ticks',()=>{
    const f=setup()
    const seen:string[]=[]
    registerZone(f.skill.id,{tick(ctx){for(const m of ctx.enc.monsters)if(m.hp>0)seen.push(`${ctx.nowMs}:${m.id}`)}})
    f.enc.monsters.push(monsterOf(f.step.data,1002,'m2'),monsterOf(f.step.data,1002,'m3'))
    placeZone(f.step,f.zone)
    f.step.atMs=1000;f.enc.nowMs=1000;tickZonesAt(f.step)
    f.enc.monsters.push(monsterOf(f.step.data,1002,'m4'))
    f.step.atMs=2000;f.enc.nowMs=2000;tickZonesAt(f.step)
    expect(seen).toEqual(['1000:m1','1000:m2','1000:m3','2000:m1','2000:m2','2000:m3','2000:m4'])
  })
  it('schedules a trap one second after placement and ticks before expiry at the same time',()=>{
    const f=setup('HT_LANDMINE')
    const times:number[]=[]
    registerZone(f.skill.id,{tick(ctx){times.push(ctx.nowMs)}})
    placeZone(f.step,{...f.zone,endsAtMs:1000,nextTickAtMs:1000,tickMs:null})
    expect(nextZoneAt(f.enc)).toBe(1000)
    f.enc.next={[f.player.id]:5000,[f.monster.id]:5000}
    const result=stepEncounter(deepFreeze(f.enc),1000,f.step.rng,f.step.data)
    expect(times).toEqual([1000])
    expect(result.encounter.zones).toEqual([])
    expect(result.events.map(e=>e.kind)).toEqual(['zoneEnded'])
  })
  it('Land Protector removes units except traps and songs, refuses only Fire Pillar and Pneuma, and a second one removes both (skill.cpp:11217-11233, review M1)',()=>{
    const f=setup()
    const id=(name:string)=>f.step.data.skillByName(name)!.id
    const unit=(name:string)=>({...f.zone,skillId:id(name),tickMs:null,nextTickAtMs:null})
    expect(placeZone(f.step,f.zone)).not.toBeNull()
    expect(placeZone(f.step,unit('HT_ANKLESNARE'))).not.toBeNull()
    expect(placeZone(f.step,unit('BA_WHISTLE'))).not.toBeNull()
    expect(placeZone(f.step,unit('WZ_FIREPILLAR'))).not.toBeNull()
    const land={...f.zone,skillId:id('SA_LANDPROTECTOR'),side:'both' as const,nextTickAtMs:null,tickMs:null}
    expect(placeZone(f.step,land)).not.toBeNull()
    expect(f.enc.zones!.map(z=>f.step.data.skill(z.skillId)!.aegisName)).toEqual(['HT_ANKLESNARE','BA_WHISTLE','SA_LANDPROTECTOR'])
    expect(placeZone(f.step,unit('WZ_FIREPILLAR'))).toBeNull()
    expect(placeZone(f.step,unit('AL_PNEUMA'))).toBeNull()
    expect(placeZone(f.step,f.zone)).not.toBeNull()
    expect(placeZone(f.step,land)).toBeNull()
    expect(f.enc.zones!.map(z=>f.step.data.skill(z.skillId)!.aegisName)).toEqual(['HT_ANKLESNARE','BA_WHISTLE','WZ_STORMGUST'])
    f.enc.zones=[]
    const mine=f.step.data.skillByName('WZ_FIREPILLAR')!
    const cap=mine.activeInstances[0]!
    expect(cap).toBeGreaterThan(0)
    for(let i=0;i<cap;i++) expect(placeZone(f.step,{...f.zone,skillId:mine.id})).not.toBeNull()
    expect(placeZone(f.step,{...f.zone,skillId:mine.id})).toBeNull()
  })
  it('Safety Wall blocks exactly its melee hit count, but neither ranged nor magic hits (:1440)',()=>{
    const f=setup('MG_SAFETYWALL')
    placeZone(f.step,{...f.zone,side:'party',covers:'one',targetId:f.player.id,tickMs:null,nextTickAtMs:null,hitsLeft:2})
    const hp=f.player.hp
    expect(hurt(f.step,f.monster,f.player,10)).toBe(0)
    f.monster.attackRangeCells=4
    expect(hurt(f.step,f.monster,f.player,10)).toBe(10)
    f.monster.attackRangeCells=1
    expect(hurt(f.step,f.monster,f.player,10,{sourceId:f.monster.id,amount:10,kind:'magic',ranged:false,skillId:19,blocked:false})).toBe(10)
    expect(hurt(f.step,f.monster,f.player,10)).toBe(0)
    expect(hurt(f.step,f.monster,f.player,10)).toBe(10)
    expect(f.player.hp).toBe(hp-30)
  })
  it('Pneuma covers one row against ranged non-magic damage and does not stack with Safety Wall (:1475)',()=>{
    const f=setup('AL_PNEUMA')
    f.player.attackRangeCells=5
    const back={...f.player,id:'c2'},front={...f.player,id:'c3',attackRangeCells:1}
    f.enc.players.push(back,front)
    const zone=placeZone(f.step,{...f.zone,side:'party',covers:'row',row:'back',tickMs:null,nextTickAtMs:null})!
    expect(zonesCovering(f.enc,back).map(z=>z.id)).toEqual([zone.id])
    f.monster.attackRangeCells=4
    expect(hurt(f.step,f.monster,back,10)).toBe(0)
    expect(hurt(f.step,f.monster,front,10)).toBe(10)
    expect(hurt(f.step,f.monster,back,10,{sourceId:f.monster.id,amount:10,kind:'magic',ranged:true,skillId:19,blocked:false})).toBe(10)
    const wall=f.step.data.skillByName('MG_SAFETYWALL')!
    expect(placeZone(f.step,{...f.zone,skillId:wall.id,side:'party',covers:'one',targetId:back.id,tickMs:null,nextTickAtMs:null,hitsLeft:2})).toBeNull()
  })
  it('a second Safety Wall or Pneuma does not go down where one of the same kind already is (skill.cpp:3369-3377, review M2)',()=>{
    const f=setup('AL_PNEUMA')
    f.player.attackRangeCells=5
    expect(placeZone(f.step,{...f.zone,side:'party',covers:'row',row:'back',tickMs:null,nextTickAtMs:null})).not.toBeNull()
    expect(placeZone(f.step,{...f.zone,side:'party',covers:'one',targetId:f.player.id,tickMs:null,nextTickAtMs:null})).toBeNull()
    const g=setup('MG_SAFETYWALL')
    const wall={...g.zone,side:'party' as const,covers:'one' as const,targetId:g.player.id,tickMs:null,nextTickAtMs:null,hitsLeft:2}
    expect(placeZone(g.step,wall)).not.toBeNull()
    expect(placeZone(g.step,wall)).toBeNull()
    expect(g.enc.zones).toHaveLength(1)
  })
  it('delays melee movement by cells times walk speed; ranged and immune monsters ignore knockback',()=>{
    const f=setup()
    // Lunatic's imported walk speed is 200 ms/cell.
    const rabbit=monsterOf(f.step.data,1063,'m2')
    expect(f.step.data.mob(1063)!.walkSpeed).toBe(200)
    f.enc.monsters.push(rabbit)
    f.enc.next[rabbit.id]=1000
    knockBack(f.step,rabbit,2)
    expect(f.enc.next[rabbit.id]).toBe(1400)
    const immune=monsterOf(f.step.data,1039,'boss')
    f.enc.monsters.push(immune);f.enc.next.boss=1000
    knockBack(f.step,immune,2)
    expect(f.enc.next.boss).toBe(1000)
    rabbit.attackRangeCells=4
    knockBack(f.step,rabbit,2)
    expect(f.enc.next[rabbit.id]).toBe(1400)
  })
  it('does not mutate the saved zone snapshot when later ticks run',()=>{
    const f=setup()
    registerZone(f.skill.id,{tick(){}})
    placeZone(f.step,f.zone)
    const before=JSON.stringify(f.enc)
    f.enc.next={[f.player.id]:5000,[f.monster.id]:5000}
    const saved=deepFreeze({...f.enc})
    const result=stepEncounter(saved,1000,f.step.rng,f.step.data)
    expect(result.encounter.zones![0]!.nextTickAtMs).toBe(2000)
    expect(saved.zones![0]!.nextTickAtMs).toBe(1000)
    expect(before).toContain('"nextTickAtMs":1000')
  })
  it('runs enter hooks once per covered fighter and end hooks once, without a tick interval',()=>{
    const f=setup(),entered:string[]=[],ended:string[]=[]
    registerZone(f.skill.id,{onEnter(_ctx,target){entered.push(target.id)},end(_ctx,reason){ended.push(reason)}})
    placeZone(f.step,{...f.zone,tickMs:null,nextTickAtMs:null,endsAtMs:1000})
    expect(entered).toEqual(['m1'])
    f.enc.monsters.push(monsterOf(f.step.data,1002,'m2'))
    f.step.atMs=500;f.enc.nowMs=500;tickZonesAt(f.step);tickZonesAt(f.step)
    expect(entered).toEqual(['m1','m2'])
    f.step.atMs=1000;f.enc.nowMs=1000;tickZonesAt(f.step);tickZonesAt(f.step)
    expect(ended).toEqual(['expired'])
  })
})

describe('hiding target rules',()=>{
  it('skips a hidden fighter for ordinary monsters, permits detectors, and reveals monsters',()=>{
    const f=setup()
    f.player.statuses={Hiding:{endsAtMs:5000,level:1}}
    const other={...f.player,id:'c2',statuses:{}}
    f.enc.players.push(other)
    expect(pickTarget(f.enc,f.monster,f.step.data)?.id).toBe('c2')
    const detector=f.step.data.mob(1001)!
    const sees=monsterOf(f.step.data,detector.id,'detector')
    expect(canBeTargeted(f.enc,sees,f.player,false,f.step.data)).toBe(true)
    f.monster.statuses={Cloaking:{endsAtMs:5000,level:1}}
    expect(canBeTargeted(f.enc,f.player,f.monster,false,f.step.data)).toBe(false)
    expect(canBeTargeted(f.enc,f.player,f.monster,true,f.step.data)).toBe(true)
    reveal(f.step,f.monster)
    expect(canBeTargeted(f.enc,f.player,f.monster,false,f.step.data)).toBe(true)
  })
})
