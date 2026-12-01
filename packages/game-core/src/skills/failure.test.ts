import {describe,expect,it} from 'vitest'
import {statusFight} from '../statuses/test-kit.ts'
import {registerSkill} from './registry.ts'
import {stepEncounter} from '../fight/step.ts'
import {placeZone,registerZone} from './zones.ts'
import {createRng} from '../rng.ts'
import {runSkillHandler} from './failure.ts'

describe('skill handler failure isolation',()=>{
  it('restores both casters after a nested throw and does not run the disabled handler again',()=>{
    const {step,player,monster}=statusFight()
    const seen:unknown[]=[]
    runSkillHandler(step,player,5,()=>{
      runSkillHandler(step,monster,15,()=>{
        seen.push([step.skillIds?.get(player.id),step.skillIds?.get(monster.id)])
        throw new Error('broken nested handler')
      })
      seen.push([step.skillIds?.get(player.id),step.skillIds?.get(monster.id)])
      expect(runSkillHandler(step,monster,15,()=>{throw new Error('must not run')})).toBeUndefined()
    })
    expect(seen).toEqual([[5,15],[5,undefined]])
    expect(step.skillIds?.size).toBe(0)
    expect(step.enc.disabledSkills).toEqual([15])
    expect(step.events?.filter(event=>event.kind==='engineWarning')).toHaveLength(1)
  })
  it.each(['use','usableOn'] as const)('disables a throwing %s once and finishes background combat',where=>{
    const f=statusFight(),skill=f.step.data.skillByName('MG_FIREBALL')!
    const character={...f.draft.state.characters.c1!,skills:{[skill.id]:1},skillRules:[{id:'r1',when:{kind:'always' as const},then:{kind:'skill' as const,skillId:skill.id,level:1}}]}
    f.draft.state.characters.c1=character
    f.player.stats.dex=150
    f.player.sp=10000;f.player.maxSp=10000
    f.player.hp=f.player.maxHp=1_000_000
    f.monster.hp=f.monster.maxHp=1_000_000
    let calls=0
    const fail=()=>{calls++;throw new Error('broken handler')}
    registerSkill(skill.id,where==='use'?{use:fail}:{use(){},usableOn:fail})
    const result=stepEncounter(f.enc,600000,createRng(7),f.step.data,{world:f.step.world!})
    expect(result.result).toBe('timeout')
    expect(calls).toBe(1)
    expect(result.events.filter(e=>e.kind==='engineWarning')).toEqual([expect.objectContaining({skillId:skill.id})])
    expect(result.encounter.disabledSkills).toEqual([skill.id])
    expect(result.events.some(e=>e.kind==='attack')).toBe(true)
  })
  it('disables throwing zone ticks and preserves deterministic time advancement',()=>{
    const f=statusFight(),skill=f.step.data.skillByName('WZ_STORMGUST')!
    let calls=0
    registerZone(skill.id,{tick(){calls++;throw new Error('broken tick')}})
    placeZone(f.step,{skillId:skill.id,level:1,ownerId:f.player.id,side:'monsters',covers:'all',targetId:null,row:null,endsAtMs:4600,tickMs:450,nextTickAtMs:450,hitsLeft:null})
    f.enc.next={[f.player.id]:10000,[f.monster.id]:10000}
    const result=stepEncounter(f.enc,5000,f.step.rng,f.step.data)
    expect(calls).toBe(1)
    expect(result.events.filter(e=>e.kind==='engineWarning')).toHaveLength(1)
    expect(result.encounter.zones).toEqual([])
  })
})
