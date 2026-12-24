import { describe, expect, it } from 'vitest'
import { openEncounter } from '../fight/encounter.ts'
import { companionSkillLanded } from '../skills/homunculus.ts'
import { statusFight } from '../statuses/test-kit.ts'
import { addCharacter, debugGame } from '../engine/test-kit.ts'
import { placeZone } from '../skills/zones.ts'
import { serializeSave, parseSave } from './serialize.ts'
import { CURRENT_SAVE_VERSION } from './migrate.ts'

function savedFight(){
  const f=statusFight()
  const {state}=addCharacter(debugGame(),f.step.data,{job:'Knight',baseLevel:50,jobLevel:40})
  placeZone(f.step,{skillId:f.step.data.skillByName('MG_SAFETYWALL')!.id,level:1,ownerId:'c1',side:'party',covers:'one',targetId:'c1',row:null,endsAtMs:5000,tickMs:null,nextTickAtMs:null,hitsLeft:3,vals:[1,2]})
  f.player.spheres=3
  f.player.casting={skillId:19,level:1,targetId:'m1',startedAtMs:0,defenseReduction:25}
  state.parties.p1!.encounter=f.enc
  return {state,enc:f.enc,player:f.player,zone:f.enc.zones![0]!}
}

describe('stage 5 encounter fields',()=>{
  it('copies and saves a pending companion delay independently, with absence safe for old saves',()=>{
    const f=savedFight();f.player.companionSkillDelayUntilMs=9000
    const copy=openEncounter(f.enc)
    expect(companionSkillLanded(copy.players[0]!)).toBe(9000)
    expect(f.player.companionSkillDelayUntilMs).toBe(9000)
    const parsed=parseSave(serializeSave(f.state))
    if(!('state' in parsed))throw new Error('save failed')
    expect(companionSkillLanded(parsed.state.parties.p1!.encounter!.players[0]!)).toBe(9000)
    expect(companionSkillLanded(copy.players[0]!)).toBeUndefined()
    delete f.player.companionSkillDelayUntilMs
    expect(parseSave(serializeSave(f.state))).toHaveProperty('state')
  })
  it.each([-1,0.5,null])('rejects invalid pending companion delay %j',value=>{
    const f=savedFight();Object.assign(f.player,{companionSkillDelayUntilMs:value})
    expect(parseSave(serializeSave(f.state))).toMatchObject({error:'invalid'})
  })
  it('round trips monster Soul Change usage and rejects a non-boolean marker',()=>{
    const f=savedFight();f.enc.monsters[0]!.soulChanged=true
    const parsed=parseSave(serializeSave(f.state))
    expect('state' in parsed&&parsed.state.parties.p1!.encounter!.monsters[0]).toMatchObject({soulChanged:true})
    Object.assign(f.enc.monsters[0]!,{soulChanged:1});expect(parseSave(serializeSave(f.state))).toMatchObject({error:'invalid'})
  })
  it('round trips a Free Cast timer, selected automatic spell and skill-only delay',()=>{
    const f=savedFight();f.player.casting={...f.player.casting!,endsAtMs:7000,selectedSkillId:19};f.player.skillReadyAtMs=9000
    const parsed=parseSave(serializeSave(f.state))
    expect('state' in parsed&&parsed.state.parties.p1!.encounter!.players[0]).toMatchObject({casting:{endsAtMs:7000,selectedSkillId:19},skillReadyAtMs:9000})
  })
  it.each([{endsAtMs:-1},{endsAtMs:0.5},{selectedSkillId:0},{selectedSkillId:1.5}])('rejects malformed concurrent cast fields %j',value=>{
    const f=savedFight();Object.assign(f.player.casting!,value);expect(parseSave(serializeSave(f.state))).toMatchObject({error:'invalid'})
  })
  it('round trips shared skill-unit windows and Storm Gust hit counters',()=>{
    const f=savedFight()
    f.player.stormGustHits=2;f.player.unitHitAt={89:450,85:1250}
    const parsed=parseSave(serializeSave(f.state))
    expect('state' in parsed&&parsed.state.parties.p1!.encounter!.players[0]).toMatchObject({stormGustHits:2,unitHitAt:{89:450,85:1250}})
  })
  it.each([{stormGustHits:-1},{stormGustHits:251},{stormGustHits:0.5},{unitHitAt:{89:-1}},{unitHitAt:{0:5}},{unitHitAt:{bad:5}},{unitHitAt:[]}])('rejects malformed skill-unit counters %j',value=>{
    const f=savedFight();Object.assign(f.player,value)
    expect(parseSave(serializeSave(f.state))).toMatchObject({error:'invalid'})
  })
  it('round trips failed skill ids and rejects malformed or duplicate breaker entries',()=>{
    const f=savedFight()
    f.enc.disabledSkills=[89]
    expect(parseSave(serializeSave(f.state))).toHaveProperty('state')
    for(const value of [[89,89],[-1],[0.5],'invalid']){
      Object.assign(f.enc,{disabledSkills:value})
      expect(parseSave(serializeSave(f.state))).toMatchObject({error:'invalid'})
    }
  })
  it('round trips plain zones, spirit spheres, job and pending cast fields at the current version',()=>{
    const {state,enc}=savedFight()
    const parsed=parseSave(serializeSave(state))
    expect('state' in parsed).toBe(true)
    if('state' in parsed){
      expect(parsed.state.version).toBe(CURRENT_SAVE_VERSION)
      expect(parsed.state.parties.p1!.encounter).toEqual(enc)
    }
  })
  it.each([
    {field:'nextTickAtMs',value:-1},{field:'tickMs',value:0},{field:'hitsLeft',value:0.5},
    {field:'side',value:'invalid'},{field:'row',value:'middle'},{field:'vals',value:[0.1]}
  ])('rejects invalid zone $field',({field,value})=>{
    const f=savedFight()
    Object.assign(f.zone,{[field]:value})
    expect(parseSave(serializeSave(f.state))).toMatchObject({error:'invalid'})
  })
  it.each([-1,0.5,6])('rejects invalid sphere count %s',spheres=>{
    const f=savedFight();f.player.spheres=spheres
    expect(parseSave(serializeSave(f.state))).toMatchObject({error:'invalid'})
  })
  it('rejects duplicate zone ids and invalid cast defense percentages',()=>{
    const f=savedFight()
    f.enc.zones!.push({...f.zone})
    expect(parseSave(serializeSave(f.state))).toMatchObject({error:'invalid'})
    f.enc.zones=[f.zone];f.player.casting!.defenseReduction=101
    expect(parseSave(serializeSave(f.state))).toMatchObject({error:'invalid'})
  })
})

describe('monster skill fields (stage 5 Task 12)',()=>{
  it('round trips line delays, the skill clock, a master, the last skill and a line cast',()=>{
    const f=savedFight()
    const mob=f.enc.monsters[0]!
    Object.assign(mob,{skillDelays:{0:5000,3:7000},skillCheckAtMs:-1000,masterId:'m9',lastSkillId:28,casting:{skillId:28,level:5,targetId:mob.id,startedAtMs:0,interruptible:true,line:2}})
    const parsed=parseSave(serializeSave(f.state))
    expect('state' in parsed&&parsed.state.parties.p1!.encounter!.monsters[0]).toMatchObject({skillDelays:{0:5000,3:7000},masterId:'m9',lastSkillId:28,casting:{line:2,interruptible:true}})
  })
  it.each([{skillDelays:{x:5}},{skillDelays:{'01':5}},{skillDelays:{0:0.5}},{skillDelays:[]},{skillCheckAtMs:0.5},{masterId:''},{lastSkillId:0}])('rejects malformed monster field %j',value=>{
    const f=savedFight();Object.assign(f.enc.monsters[0]!,value)
    expect(parseSave(serializeSave(f.state))).toMatchObject({error:'invalid'})
  })
})
