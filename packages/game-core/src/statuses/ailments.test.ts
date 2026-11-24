import { describe, expect, it } from 'vitest'
import { applyStatus, endStatus, hasStatus, tickStatusesAt, statusBlocks } from './engine.ts'
import { applyFinalStatusModifiers, attackPercentOf } from './registry.ts'
import { statusFight } from './test-kit.ts'
import { hurt } from '../fight/damage.ts'
import { criticalChance } from '../combat/critical.ts'
import { stepEncounter } from '../fight/step.ts'
import { openEncounter } from '../fight/encounter.ts'
import { createRng } from '../rng.ts'

const certain = (source: ReturnType<typeof statusFight>['player'], durationMs=30000) => ({source,level:1,durationMs,ratePer10000:10000,noRateDef:true,noTickDef:true})

describe('ailments: reference status.cpp formulas', () => {
  it('Blind subtracts a truncated quarter, not truncation of three quarters (:7569,7681)', () => {
    const {monster}=statusFight()
    const actor={...monster,hit:101,flee:103,statuses:{Blind:{level:1,endsAtMs:1000}}}
    applyFinalStatusModifiers(actor)
    expect([actor.hit,actor.flee]).toEqual([76,78])
  })
  it('Curse sets LUK zero and reduces weapon attack by 25% (:7123; battle.cpp:4361)', () => {
    const {step,player}=statusFight()
    expect(applyStatus(step,player,'Curse',certain(player))).toBe(true)
    expect(player.stats.luk).toBe(0)
    expect(attackPercentOf(player)).toBe(75)
    endStatus(step,player,'Curse','removed')
    expect(player.stats.luk).toBe(30)
  })
  it.each(['Freeze','Stone'])('%s halves hard DEF and adds a truncated 25%% MDEF (:7792,7950)', (name) => {
    const {monster}=statusFight()
    const actor={...monster,def:101,mdef:101,statuses:{[name]:{level:1,endsAtMs:1000}}}
    applyFinalStatusModifiers(actor)
    expect([actor.def,actor.mdef]).toEqual([50,126])
    expect([actor.element,actor.elementLevel]).toEqual([name==='Freeze'?'Water':'Earth',1])
    const capped={...monster,mdef:127,statuses:{[name]:{level:1,endsAtMs:1000}}}
    applyFinalStatusModifiers(capped)
    expect(capped.mdef).toBe(127)
  })
  it.each(['Poison','Dpoison'])('%s reduces soft DEF for all and hard DEF for monsters only (:7796,7887)', (name) => {
    const {monster}=statusFight()
    const actor={...monster,def:101,def2:101,statuses:{[name]:{level:1,endsAtMs:1000}}}
    applyFinalStatusModifiers(actor)
    expect([actor.def,actor.def2]).toEqual([75,75])
    const player={...actor,kind:'player' as const,def:101,def2:101}
    applyFinalStatusModifiers(player)
    expect([player.def,player.def2]).toEqual([101,75])
  })
  it('Poison ticks each second, uses different player/monster rates and stops below a quarter (:14242)', () => {
    for (const side of ['player','monster'] as const) {
      const {step,player,monster}=statusFight()
      const actor=side==='player'?player:monster
      expect(applyStatus(step,actor,'Poison',certain(player))).toBe(true)
      actor.maxHp=1000;actor.hp=1000
      step.atMs=1000;step.enc.nowMs=1000;tickStatusesAt(step)
      expect(actor.hp).toBe(side==='player'?983:993)
      actor.hp=250
      step.atMs=2000;step.enc.nowMs=2000;tickStatusesAt(step)
      expect(actor.hp).toBe(250)
    }
  })
  it('Dpoison causes 10%/15% initial damage and then its own periodic damage (:11151,14242)', () => {
    const {step,player,monster}=statusFight({job:'Novice',baseLevel:1,stats:{str:1,agi:1,vit:1,int:1,dex:1,luk:1}})
    expect(player.maxHp).toBe(40)
    expect(monster.maxHp).toBe(50)
    expect(applyStatus(step,player,'Dpoison',certain(player))).toBe(true)
    expect(applyStatus(step,monster,'Dpoison',certain(player))).toBe(true)
    expect([player.hp,monster.hp]).toEqual([36,43])
    step.atMs=1000;step.enc.nowMs=1000;tickStatusesAt(step)
    expect([player.hp,monster.hp]).toEqual([34,41])
  })
  it('StoneWait becomes full Stone after its delay, with Earth element and 5-second damage ticks (:10250,9564)', () => {
    const {step,player,monster}=statusFight()
    expect(applyStatus(step,monster,'StoneWait',{...certain(player,1000),vals:[5000]})).toBe(true)
    expect(statusBlocks(monster,step.data,'NoAttack')).toBe(true)
    expect(monster.element).not.toBe('Earth')
    step.atMs=1000;step.enc.nowMs=1000;tickStatusesAt(step)
    expect(hasStatus(monster,'StoneWait')).toBe(false)
    expect(hasStatus(monster,'Stone')).toBe(true)
    expect(monster.statuses.Stone!.endsAtMs).toBe(6000)
    expect(monster.statuses.Stone!.nextTickAtMs).toBe(6000)
    expect(monster.element).toBe('Earth')
  })
  it('Bleeding uses 200..799 damage every 10 seconds and cannot kill a monster (:14255)', () => {
    const {step,player,monster}=statusFight()
    expect(applyStatus(step,monster,'Bleeding',certain(player))).toBe(true)
    step.atMs=10000;step.enc.nowMs=10000;tickStatusesAt(step)
    expect(monster.hp).toBe(1)
  })
  it('Stun and Sleep block attacking; Silence blocks casting; Confusion is present without inventing map movement', () => {
    for (const name of ['Stun','Sleep','Silence','Confusion']) {
      const {step,player,monster}=statusFight()
      expect(applyStatus(step,monster,name,certain(player))).toBe(true)
      expect(statusBlocks(monster,step.data,'NoAttack')).toBe(name==='Stun'||name==='Sleep')
      expect(statusBlocks(monster,step.data,'NoCast')).toBe(name!=='Confusion')
    }
  })
  it('Sleep doubles critical chance after LUK defense and is broken by actual damage (battle.cpp:3063)', () => {
    const {step,player,monster}=statusFight()
    const attacker={...player,critical:170}
    const defender={...monster,stats:{...monster.stats,luk:20},statuses:{Sleep:{level:1,endsAtMs:1000}}}
    expect(criticalChance(attacker,defender)).toBe(260)
    expect(applyStatus(step,monster,'Sleep',certain(player))).toBe(true)
    hurt(step,player,monster,1)
    expect(hasStatus(monster,'Sleep')).toBe(false)
  })
  it('gets identical status ticks and actions in one call or uneven slices, preserving input snapshots', () => {
    const {step,player,monster}=statusFight()
    expect(applyStatus(step,monster,'Poison',certain(player,10000))).toBe(true)
    // Do not let the low-level test finish the fight before all due status times are exercised.
    step.enc.next={}
    const before=JSON.stringify(step.enc)
    const all=stepEncounter(step.enc,12000,createRng(17),step.data)
    let sliced=openEncounter(step.enc)
    const rng=createRng(17)
    const events=[]
    for(const at of [11,999,1000,1999,3765,9999,12000]) {
      const result=stepEncounter(sliced,at,rng,step.data)
      sliced=result.encounter;events.push(...result.events)
    }
    expect(sliced).toEqual(all.encounter)
    expect(events).toEqual(all.events)
    expect(JSON.stringify(step.enc)).toBe(before)
  })
})
