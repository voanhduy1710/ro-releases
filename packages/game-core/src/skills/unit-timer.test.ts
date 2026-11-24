import {describe,expect,it} from 'vitest'
import {skillTest} from './testkit.ts'
import {skillHandler} from './registry.ts'
import {placeZone,registerZone,tickZonesAt,type Zone} from './zones.ts'
import {firstUnitPassAt,SKILL_UNIT_TIMER_MS} from './generic.ts'
import {skillLevel} from './level.ts'
import './second/wizard.ts'
import './second/high-wizard.ts'
import './second/crusader.ts'
import './second/paladin.ts'
import './second/assassin.ts'
import './second/priest.ts'
import './second/bard.ts'
import './mage.ts'

// The skill unit timer passes every unit each 100 ms (SKILLUNITTIMER_INTERVAL, skill.cpp:55). A new unit's tick-set
// entry starts at the current tick, so a target is hit on the first pass after placement, then every interval
// (skill_unitgrouptickset_search, skill.cpp:6766-6771). Expiry is checked before the unit hits
// (skill.cpp:12217-12218, 12362-12369), so a pulse due on the unit's end does not land (review R3).
describe('skill unit timer: first pass and end',()=>{
  it.each([
    ['Wizard','WZ_STORMGUST',10],
    ['Wizard','WZ_HEAVENDRIVE',5],
    ['Wizard','WZ_VERMILION',10],
    ['Mage','MG_THUNDERSTORM',10],
    ['High_Wizard','HW_GRAVITATION',5],
    ['Crusader','CR_GRANDCROSS',10],
    ['Paladin','PA_GOSPEL',10],
    ['Assassin','AS_VENOMDUST',10],
    ['Priest','PR_SANCTUARY',5],
    ['Priest','PR_MAGNUS',5]
  ])('%s %s %i is first passed 100 ms after placement, before its end',(job,name,level)=>{
    const f=skillTest({job,target:{hp:1000000,maxHp:1000000}})
    const ctx=f.context(name,level)
    skillHandler(ctx.skill.id)!.use(ctx)
    const zone=f.enc.zones!.find(z=>z.skillId===ctx.skill.id)!
    const duration=skillLevel(ctx.skill.duration1,level)!
    expect(zone.endsAtMs).toBe(duration)
    expect(zone.nextTickAtMs).toBe(Math.min(SKILL_UNIT_TIMER_MS,duration-1))
  })

  it('keeps the first pass of a 100 ms unit a millisecond inside it, and Meteor its own delay',()=>{
    expect(firstUnitPassAt(5000,4600)).toBe(5100)
    expect(firstUnitPassAt(5000,100)).toBe(5099)
    expect(firstUnitPassAt(5000,2000,700)).toBe(5700)
    expect(firstUnitPassAt(5000,0)).toBe(5000)
  })

  function probe(zone:Partial<Omit<Zone,'id'>>) {
    const f=skillTest({job:'Wizard',target:{hp:1000000,maxHp:1000000}})
    const id=f.step.data.skillByName('WZ_FIREPILLAR')!.id
    const times:number[]=[]
    registerZone(id,{tick(ctx){times.push(ctx.nowMs)}})
    placeZone(f.step,{skillId:id,level:1,ownerId:f.player.id,side:'monsters',covers:'all',targetId:null,row:null,endsAtMs:2000,tickMs:1000,nextTickAtMs:1000,hitsLeft:null,...zone})
    for(const at of [1000,2000]){f.step.atMs=at;f.enc.nowMs=at;tickZonesAt(f.step)}
    return {times,zones:f.enc.zones}
  }

  it('a timed pulse due on the end does not land; the zone still ends there',()=>{
    expect(probe({})).toEqual({times:[1000],zones:[]})
  })

  it('a one-off burst (no interval) and a count-limited zone still land on their end',()=>{
    expect(probe({endsAtMs:1000,tickMs:null}).times).toEqual([1000])
    expect(probe({endsAtMs:1000,hitsLeft:1}).times).toEqual([1000])
  })

  it('Storm Gust 10 hits ten times over its 4600 ms, nothing on the end (10 pulses at 100 + 450k)',()=>{
    const f=skillTest({job:'Wizard',target:{hp:100000000,maxHp:100000000,mdef:0,mdef2:0}})
    f.monster.race='Undead' // cannot be frozen, so every pulse hits
    skillHandler(89)!.use(f.context('WZ_STORMGUST',10))
    for(let at=1;at<=4700;at++){f.step.atMs=at;f.enc.nowMs=at;tickZonesAt(f.step)}
    const pulses=[...new Set(f.step.events!.filter(e=>e.kind==='skillDamage').map(e=>e.atMs))]
    expect(pulses).toEqual([100,550,1000,1450,1900,2350,2800,3250,3700,4150])
  })
})
