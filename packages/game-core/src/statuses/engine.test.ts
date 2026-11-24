import { describe, expect, it } from 'vitest'
import { applyStatus, endStatus, hasStatus, statusBlocks, tickStatusesAt } from './engine.ts'
import { nextStatusAt } from './due.ts'
import { statusFight } from './test-kit.ts'
import { registerStatus, statusHandler } from './registry.ts'
import { stepEncounter } from '../fight/step.ts'
import { openEncounter } from '../fight/encounter.ts'
import { reportDeath } from '../fight/damage.ts'
import { deepFreeze } from '../fight/test-kit.ts'
import { addBonus, emptyBonusSet } from '../equipment/bonus-set.ts'
import { runSkillHandler } from '../skills/failure.ts'

const certain = (source: ReturnType<typeof statusFight>['player'], durationMs = 5000) => ({source,level:1,durationMs,ratePer10000:10000,noRateDef:true,noTickDef:true})

describe('status lifecycle from imported status metadata', () => {
  it('Hermode and Golden Thief Bug block statuses from magic skills only (status.cpp:9636-9647, review M4)', () => {
    const {step,player,monster}=statusFight()
    player.statuses={Hermode:{level:1,endsAtMs:100000}}
    step.skillId=15 // Frost Diver: magic, aimed
    expect(applyStatus(step,player,'Freeze',certain(monster))).toBe(false)
    step.skillId=34 // Blessing: magic support
    expect(applyStatus(step,player,'Angelus',certain(monster))).toBe(false)
    step.skillId=157 // Energy Coat: a magic self skill counts only from someone else
    expect(applyStatus(step,player,'Angelus',certain(monster))).toBe(false)
    expect(applyStatus(step,player,'Angelus',certain(player))).toBe(true)
    step.skillId=5 // Bash: weapon
    expect(applyStatus(step,player,'Stun',certain(monster))).toBe(true)
    const gtb=statusFight()
    gtb.player.bonuses=emptyBonusSet();addBonus(gtb.player.bonuses,'main',{kind:'magicImmunityPercent',percent:50})
    gtb.step.skillId=15
    expect(applyStatus(gtb.step,gtb.player,'Freeze',certain(gtb.monster))).toBe(false)
    delete gtb.step.skillId // no skill running: an item or a card
    expect(applyStatus(gtb.step,gtb.player,'Freeze',certain(gtb.monster))).toBe(true)
    // A running skill handler is the current skill, nested ones included.
    expect(runSkillHandler(gtb.step,15,()=>[gtb.step.skillId,runSkillHandler(gtb.step,19,()=>gtb.step.skillId),gtb.step.skillId])).toEqual([15,19,15])
    expect(gtb.step.skillId).toBeUndefined()
  })
  it('refuses BossResist on a status-immune monster, but permits a buff without that flag (:10193)', () => {
    const {step,player,monster}=statusFight({},1039)
    expect(step.data.mob(1039)!.immunities.statusEffects).toBe(true)
    expect(applyStatus(step,monster,'Stun',certain(player))).toBe(false)
    expect(applyStatus(step,monster,'Angelus',certain(player))).toBe(true)
    // Provoke is BossResist in this actual database, contrary to the draft plan's example.
    expect(applyStatus(step,monster,'Provoke',certain(player))).toBe(false)
  })
  it('honors fail lists and rejects status application to dead targets without spending RNG', () => {
    const {step,player,monster}=statusFight()
    expect(applyStatus(step,monster,'Stun',certain(player))).toBe(true)
    const seed=step.rng.state()
    expect(applyStatus(step,monster,'Freeze',certain(player))).toBe(false)
    expect(step.rng.state()).toBe(seed)
    monster.hp=0
    expect(applyStatus(step,monster,'Blessing',certain(player))).toBe(false)
  })
  it('resolves skill-style capitalization against database-style names and metadata lists', () => {
    const {step,player}=statusFight()
    expect(step.data.status('IncreaseAgi')?.name).toBe('Increaseagi')
    player.statuses={DecreaseAgi:{endsAtMs:10000,level:1}}
    expect(applyStatus(step,player,'IncreaseAgi',certain(player))).toBe(true)
    expect(hasStatus(player,'Decreaseagi')).toBe(false)
    expect(hasStatus(player,'increaseagi')).toBe(true)
  })
  it('removes EndOnStart and EndReturn statuses according to data, not a handler-specific list', () => {
    const {step,player,monster}=statusFight()
    monster.statuses={Aeterna:{endsAtMs:5000,level:1}}
    expect(applyStatus(step,monster,'Freeze',certain(player))).toBe(true)
    expect(hasStatus(monster,'Aeterna')).toBe(false)
    endStatus(step,monster,'Freeze','removed')
    expect(applyStatus(step,monster,'Confusion',certain(player))).toBe(true)
    expect(applyStatus(step,monster,'Confusion',certain(player))).toBe(true)
    expect(hasStatus(monster,'Confusion')).toBe(false)
  })
  it('stores reference values and ticks as immutable plain JSON and keeps old statuses on the prior snapshot', () => {
    const {step,player,monster}=statusFight()
    const old=monster.statuses
    expect(applyStatus(step,monster,'Poison',certain(player))).toBe(true)
    expect(old).toEqual({})
    expect(monster.statuses.Poison).toMatchObject({sourceId:player.id,nextTickAtMs:1000,vals:[]})
    expect(JSON.parse(JSON.stringify(monster.statuses))).toEqual(monster.statuses)
    const oldEntry=monster.statuses.Poison!
    step.atMs=1000; step.enc.nowMs=1000
    tickStatusesAt(step)
    expect(oldEntry.nextTickAtMs).toBe(1000)
    expect(monster.statuses.Poison!.nextTickAtMs).toBe(2000)
  })
  it('ends a status before an attack due at exactly its expiry, and invokes end once', () => {
    const {step,player,monster}=statusFight()
    let ended=0
    // Test handler uses a real database entry so ordinary lifecycle validation still applies.
    const original=statusHandler('Blind')!
    registerStatus('Blind',{end:()=>{ended++}})
    expect(applyStatus(step,monster,'Blind',certain(player,100))).toBe(true)
    monster.hp=1
    player.hit=32767
    player.atkMin=1000;player.atkMax=1000
    step.enc.next={ [player.id]:100,[monster.id]:10000 }
    const result=stepEncounter(deepFreeze(openEncounter(step.enc)),100,step.rng,step.data,{world:step.world!})
    expect(result.events[0]).toMatchObject({kind:'statusEnd',atMs:100,status:'Blind'})
    expect(result.events.findIndex(e=>e.kind==='attack')).toBeGreaterThan(0)
    expect(result.events.find(e=>e.kind==='attack')).toMatchObject({killed:true})
    expect(ended).toBe(1)
    registerStatus('Blind',original)
  })
  it('removes statuses on death, cancels a pending cast for NoCast and resumes a stunned monster on expiry', () => {
    const {step,player,monster}=statusFight()
    monster.casting={skillId:19,level:1,targetId:player.id,startedAtMs:0}
    expect(applyStatus(step,monster,'Stun',certain(player,1000))).toBe(true)
    expect(statusBlocks(monster,step.data,'NoCast')).toBe(true)
    expect(monster.casting).toBeUndefined()
    expect(step.enc.next[monster.id]).toBeUndefined()
    expect(nextStatusAt(step.enc)).toBe(1000)
    step.atMs=1000;step.enc.nowMs=1000
    tickStatusesAt(step)
    expect(hasStatus(monster,'Stun')).toBe(false)
    expect(step.enc.next[monster.id]).toBeGreaterThan(1000)
    expect(applyStatus(step,player,'Blessing',certain(player))).toBe(true)
    player.hp=0
    reportDeath(step,player)
    expect(player.statuses).toEqual({})
  })
  it('honors NoRemoveOnDead instead of clearing those statuses with ordinary buffs', () => {
    const {step,player}=statusFight()
    expect(applyStatus(step,player,'Endure',certain(player))).toBe(true)
    expect(applyStatus(step,player,'Blessing',certain(player))).toBe(true)
    player.hp=0;reportDeath(step,player)
    expect(hasStatus(player,'Endure')).toBe(true)
    expect(hasStatus(player,'Blessing')).toBe(false)
  })
})
