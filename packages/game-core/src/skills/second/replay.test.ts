import {describe,expect,it} from 'vitest'
import {skillTest} from '../testkit.ts'
import {beginSkill} from '../pipeline.ts'
import {stepEncounter} from '../../fight/step.ts'
import './knight.ts'
import './lord-knight.ts'
import './crusader.ts'
import './paladin.ts'
import './wizard.ts'
import './high-wizard.ts'
import './professor.ts'
import '../mage.ts'

// One stepEncounter call and the same span in uneven slices must give the same encounter and events (contract Part A:
// deterministic in any step size), for one timed skill per second-job file: zones, casts, upkeep and status ends.
const cases:{job:string;skill:string;level:number;untilMs:number}[]=[
  {job:'Knight',skill:'KN_AUTOCOUNTER',level:5,untilMs:6000},
  {job:'Lord_Knight',skill:'LK_BERSERK',level:5,untilMs:16000},
  {job:'Crusader',skill:'CR_GRANDCROSS',level:10,untilMs:9000},
  {job:'Paladin',skill:'PA_GOSPEL',level:10,untilMs:22000},
  {job:'Wizard',skill:'WZ_STORMGUST',level:10,untilMs:16000},
  {job:'High_Wizard',skill:'HW_NAPALMVULCAN',level:5,untilMs:9000},
  {job:'Professor',skill:'PF_FOGWALL',level:1,untilMs:22000}
]

describe('second-job skills replay identically in one call or uneven slices',()=>{
  it.each(cases)('$job $skill',({job,skill,level,untilMs})=>{
    const setup=()=>{
      const f=skillTest({job,stats:{dex:150,vit:80,int:80},skills:{[skill]:level},seed:11,
        target:{mobId:null,hp:1000000,maxHp:1000000,def:0,def2:0,flee:0}})
      f.player.hp=f.player.maxHp=50000;f.player.sp=f.player.maxSp=5000
      const id=f.step.data.skillByName(skill)!.id
      beginSkill(f.step,f.player,f.draft.state.characters.c1!,{kind:'skill',skillId:id,level})
      return f
    }
    const a=setup(),b=setup()
    const before=JSON.stringify(b.enc)
    const one=stepEncounter(a.enc,untilMs,a.step.rng,a.step.data,{world:a.step.world!})
    let enc=b.enc;const events:typeof one.events=[]
    for(const ms of [1,99,100,1234,2601,3999,7777,untilMs-1].filter(ms=>ms<untilMs).concat(untilMs)){
      const next=stepEncounter(enc,ms,b.step.rng,b.step.data,{world:b.step.world!})
      enc=next.encounter;events.push(...next.events)
    }
    expect([...a.step.events!,...one.events].some(e=>e.kind==='skillUsed')).toBe(true)
    expect(enc).toEqual(one.encounter)
    expect(events).toEqual(one.events)
    expect(JSON.stringify(b.enc)).toBe(before)
  })
})
