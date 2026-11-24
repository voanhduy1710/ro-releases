import { describe, expect, it } from 'vitest'
import { statusFight } from './test-kit.ts'
import { applyStatus, hasStatus, tickStatusesAt } from './engine.ts'
import './stealth.ts'

describe('reference stealth upkeep',()=>{
  it('Hiding drains at remaining-seconds modulo level+3 and ends at zero SP (:11252,14191)',()=>{
    const {step,player}=statusFight()
    player.sp=1
    expect(applyStatus(step,player,'Hiding',{source:player,level:1,durationMs:30000,ratePer10000:10000})).toBe(true)
    step.atMs=1000;step.enc.nowMs=1000;tickStatusesAt(step)
    expect(player.sp).toBe(1)
    step.atMs=2000;step.enc.nowMs=2000;tickStatusesAt(step)
    expect(player.sp).toBe(0)
    expect(hasStatus(player,'Hiding')).toBe(false)
  })
  it('Cloaking uses the imported level-dependent drain interval (:11266,14172)',()=>{
    const {step,player}=statusFight()
    player.sp=2
    applyStatus(step,player,'Cloaking',{source:player,level:3,durationMs:10000,ratePer10000:10000})
    expect(player.statuses.Cloaking!.nextTickAtMs).toBe(2000)
    step.atMs=2000;step.enc.nowMs=2000;tickStatusesAt(step)
    expect(player.sp).toBe(1)
    expect(player.statuses.Cloaking!.nextTickAtMs).toBe(4000)
    step.atMs=4000;step.enc.nowMs=4000;tickStatusesAt(step)
    expect(hasStatus(player,'Cloaking')).toBe(false)
  })
  it('Chase Walk pays 10+2*level and grants 2^(level-1) STR after its first drain (:11258,14178)',()=>{
    const {step,player}=statusFight()
    player.sp=100
    const str=player.stats.str
    applyStatus(step,player,'Chasewalk',{source:player,level:3,durationMs:60000,ratePer10000:10000})
    expect(player.stats.str).toBe(str)
    step.atMs=10000;step.enc.nowMs=10000;tickStatusesAt(step)
    expect(player.sp).toBe(84)
    expect(player.stats.str).toBe(str+4)
    expect(player.statuses.Chasewalk2).toMatchObject({level:4,endsAtMs:40000})
  })
})
