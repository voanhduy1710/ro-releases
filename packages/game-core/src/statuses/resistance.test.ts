import { describe, expect, it } from 'vitest'
import type { Stats } from '@ro-idle/game-data'
import { loadTestData } from '../data/test-data.ts'
import { playerOf } from '../fight/test-kit.ts'
import type { Combatant } from '../state/types.ts'
import { statusResist } from './resistance.ts'

const data = loadTestData()
const source: Combatant = {...playerOf(data,'Knight',{}, {baseLevel:50}),stats:{str:0,agi:0,vit:0,int:0,dex:0,luk:0}}
const target = (stats: Partial<Stats> = {}, kind: Combatant['kind'] = 'player'): Combatant => ({...source,kind,stats:{...source.stats,...stats},mdef:0,statuses:{}})

describe('pre-renewal status_get_sc_def, status.cpp:9660-9972', () => {
  it('Siegfried adds val3 resistance after natural caps, unless Gospel resistance is present (:9900-9907)',()=>{
    const actor=target({vit:20})
    actor.statuses={Siegfried:{level:5,endsAtMs:10000,vals:[80,50]}}
    expect(statusResist(source,actor,'Stun',10000,5000)).toEqual({ratePer10000:3000,durationMs:1500})
    actor.statuses={...actor.statuses,Scresist:{level:10,endsAtMs:10000}}
    expect(statusResist(source,actor,'Stun',10000,5000)).toEqual({ratePer10000:7000,durationMs:3500})
    // Without stored vals the pre-re val3 is 10 * level (skill.cpp:5978): level 5 gives the same 50.
    actor.statuses={Siegfried:{level:5,endsAtMs:10000}}
    expect(statusResist(source,actor,'Stun',10000,5000)).toEqual({ratePer10000:3000,durationMs:1500})
  })
  it.each(['Stun','Silence','Bleeding'])('%s uses VIT and fixed LUK after percent reduction (:9681-9710)', (name) => {
    expect(statusResist(source,target({vit:50}),name,10000,5000)).toEqual({ratePer10000:5000,durationMs:2500})
    expect(statusResist(source,target({vit:50,luk:30}),name,10000,5000)).toEqual({ratePer10000:4700,durationMs:2200})
  })
  it('Freeze uses hard MDEF and caster LUK for duration (:9731-9734)', () => {
    expect(statusResist(source,{...target(),mdef:30},'Freeze',10000,5000)).toEqual({ratePer10000:7000,durationMs:3500})
    expect(statusResist({...source,stats:{...source.stats,luk:30}},{...target(),mdef:30},'Freeze',10000,5000)).toEqual({ratePer10000:7000,durationMs:3800})
  })
  it('Curse is impossible at zero target LUK (:9743)', () => {
    expect(statusResist(source,target(),'Curse',10000,30000)).toEqual({ratePer10000:0,durationMs:0})
  })
  it('Poison halves monster duration before its own VIT rule (:9673)', () => {
    expect(statusResist(source,target({},'monster'),'Poison',10000,60000)).toEqual({ratePer10000:10000,durationMs:30000})
    expect(statusResist(source,target({vit:30},'monster'),'Poison',10000,60000)).toEqual({ratePer10000:7000,durationMs:24000})
    expect(statusResist(source,target({vit:50,luk:30}),'Poison',10000,60000)).toEqual({ratePer10000:4700,durationMs:34500})
  })
  it('Sleep uses INT instead of VIT (:9714)', () => {
    expect(statusResist(source,target({vit:99,int:40,luk:10}),'Sleep',10000,5000)).toEqual({ratePer10000:5900,durationMs:2900})
  })
  it('StoneWait resists the rate but not the delay (:9724)', () => {
    expect(statusResist(source,{...target({luk:30}),mdef:40},'StoneWait',10000,5000)).toEqual({ratePer10000:5700,durationMs:5000})
  })
  it('Blind averages VIT/INT and Confusion reverses fixed level/LUK rate defense (:9758-9780)', () => {
    expect(statusResist(source,target({vit:50,int:20,luk:30}),'Blind',10000,5000)).toEqual({ratePer10000:6200,durationMs:2950})
    expect(statusResist(source,target({str:20,int:40,luk:30}),'Confusion',10000,5000)).toEqual({ratePer10000:7300,durationMs:3200})
  })
  it('rounds a positive reduced rate up to the next ten (:9942)', () => {
    expect(statusResist(source,target(),'Stun',4703,5000).ratePer10000).toBe(4710)
  })
  it('item resistance reduces only rate after natural resistance (:9935)', () => {
    const actor = target({vit:50,luk:30})
    actor.bonuses = {untranslated:[],main:{keyed:{statusResistance:{Stun:5000}}}}
    expect(statusResist(source,actor,'Stun',10000,5000)).toEqual({ratePer10000:2350,durationMs:2200})
  })
  it('gear against Stone works while the target turns to stone: Eff_Stone is SC_STONEWAIT (script_constants.hpp:950)', () => {
    const actor = target()
    actor.bonuses = {untranslated:[],main:{keyed:{statusResistance:{Stone:4000}}}}
    expect(statusResist(source,actor,'StoneWait',10000,5000)).toEqual({ratePer10000:6000,durationMs:5000})
  })
  it('DecreaseAgi halves player duration only and uses fixed MDEF rate defense (:9784)', () => {
    expect(statusResist(source,{...target(),mdef:30},'DecreaseAgi',10000,20000)).toEqual({ratePer10000:7000,durationMs:10000})
    expect(statusResist(source,{...target({},'monster'),mdef:30},'DecreaseAgi',10000,20000)).toEqual({ratePer10000:7000,durationMs:20000})
  })
  it('honors independent no-rate/no-duration defense and database floors (:9928-9972)', () => {
    const actor = target({vit:50,luk:30})
    expect(statusResist(source,actor,'Stun',10000,5000,{noRateDef:true})).toEqual({ratePer10000:10000,durationMs:2200})
    expect(statusResist(source,actor,'Stun',10000,5000,{noTickDef:true})).toEqual({ratePer10000:4700,durationMs:5000})
    expect(statusResist(source,target({vit:100}),'Stun',10000,5000,{minRate:500,minDurationMs:1000})).toEqual({ratePer10000:500,durationMs:1000})
  })
  it('does not apply ailment defenses to an ordinary buff (:9858)', () => {
    expect(statusResist(source,target({vit:999,int:999,luk:999}),'Blessing',10000,60000)).toEqual({ratePer10000:10000,durationMs:60000})
  })
})
