import {describe,expect,it} from 'vitest'
import {skillLevel} from './level.ts'
import {loadTestData} from '../data/test-data.ts'
import {skillTest} from './testkit.ts'
import {magicHit,castTimeMs,skillCost} from './pipeline.ts'

describe('reference skill_get_lv',()=>{
  it('extrapolates past thirteen with each signed integer half truncated separately',()=>{
    const values=[...Array(10).fill(0),8,11,15]
    expect(skillLevel(values,13)).toBe(15)
    expect(skillLevel(values,14)).toBe(20)
    expect(skillLevel(values,15)).toBe(23)
    expect(skillLevel([...Array(10).fill(0),20,17,13],14)).toBe(8)
    expect(skillLevel(Array(13).fill(1),99)).toBe(1)
    expect(skillLevel(Array(13).fill(-10),99)).toBe(-10)
  })
  it.each([['MG_FIREBOLT',20,20],['WZ_JUPITEL',20,22],['WZ_WATERBALL',20,1]])('%s retains real above-cap hit count at %i',(name,level,hits)=>{
    expect(skillLevel(loadTestData().skillByName(name)!.hitCount,level)).toBe(hits)
  })
  it('Storm Gust 20 retains Water, ten 450ms pulses and its extrapolated cast time',()=>{
    const skill=loadTestData().skillByName('WZ_STORMGUST')!
    expect(skillLevel(skill.element,20)).toBe('Water')
    expect(skillLevel(skill.duration1,20)).toBe(4600)
    // 18,000 + (8 * 1,000 / 2) + (7 * 1,000 / 2); the reference's offset is intentional.
    expect(castTimeMs(skill,20,0)).toBe(25500)
    const f=skillTest({job:'Wizard',target:{mobId:null,hp:100000,maxHp:100000,mdef:0,mdef2:0,element:'Fire',elementLevel:1}})
    f.player.matkMin=f.player.matkMax=100
    magicHit(f.context('WZ_STORMGUST',20),f.monster,{ratioPercent:900})
    expect(f.step.events!.find(e=>e.kind==='skillDamage')).toMatchObject({damage:1350})
  })
  it('Fire Bolt 20 deals twenty Fire hits, while requirements cap at server storage level thirteen',()=>{
    const f=skillTest({job:'Wizard',target:{mobId:null,hp:100000,maxHp:100000,mdef:0,mdef2:0,element:'Neutral',elementLevel:1}})
    f.player.matkMin=f.player.matkMax=100
    magicHit(f.context('MG_FIREBOLT',20),f.monster,{ratioPercent:100})
    expect(f.step.events!.find(e=>e.kind==='skillDamage')).toMatchObject({damage:2000,hits:20})
    expect(skillCost(f.step.data.skillByName('MG_FIREBOLT')!,20).sp).toBe(36)
  })
})
