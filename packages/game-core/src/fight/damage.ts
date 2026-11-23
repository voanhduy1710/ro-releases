import { hasBonus } from '../equipment/bonus-set.ts'
import type { Combatant } from '../state/types.ts'
import { STATUS } from '../statuses/buffs.ts'
import { endStatuses,refit } from './status-changes.ts'
import { countAttackers, isOnPlayerSide } from './targeting.ts'
import type { FightStep } from './world.ts'
import { zoneHit } from '../skills/zones.ts'
import { visitStatusHandlers, visitHpTakenHandlers,visitBeforeHitHandlers, type IncomingHit } from '../statuses/registry.ts'
import {endDevotionsFrom} from '../statuses/devotion.ts'
import {passiveAttackLanded} from '../skills/passives.ts'
import {monsterCastBroken,monsterDied,monsterHit} from '../skills/monster-ai.ts'

/**
 * Takes damage off a fighter's HP and returns what it really lost: a blow cannot take more HP than is left
 * (status_damage, status.cpp:1534). Keeps the damage records, breaks the target's cast and counts the hit against
 * its Endure. Does not report the death: the caller reports its own event first, then calls `reportDeath`.
 */
export function hurt(step: FightStep, source: Combatant, target: Combatant, damage: number, hit?:IncomingHit): number {
  if(target.hp<=0) return 0
  const incoming:IncomingHit=hit ?? {sourceId:source.id,amount:damage,kind:'weapon',ranged:source.attackRangeCells>3,skillId:null,blocked:false}
  if(incoming.element!==undefined)visitBeforeHitHandlers(target,(handler,status,name)=>handler.onBeforeHit?.({step,self:target,status,name},incoming))
  if(damage<=0)return 0
  const bypass=incoming.skillId===367||incoming.skillId===484 // Pre-renewal Pressure/Gravitation (battle.cpp:1704).
  let resolved:IncomingHit=incoming
  // Reference order: Lex Aeterna / Assumptio (battle_calc_damage), then Kyrie, then Safety Wall / Pneuma, then the
  // other blocking statuses (battle_status_block_damage, battle.cpp:1291,1440,1475,1521).
  const statusPass=(early:boolean)=>visitStatusHandlers(target,(handler,status,name)=>{
    if(!resolved.blocked&&handler.onDamageTaken!==undefined&&(handler.beforeCellProtection===true)===early) resolved=handler.onDamageTaken({step,self:target,name,status},resolved)
  })
  if(!bypass){statusPass(true);if(!resolved.blocked)resolved=zoneHit(step,target,resolved);statusPass(false)}
  Object.assign(incoming,resolved)
  incoming.amount=Math.max(Math.trunc(resolved.blocked?0:resolved.amount),0)
  const taken=takeHp(step,source,target,incoming.amount)
  if(source.hp>0&&taken>0){
    const out={targetId:target.id,amount:taken,kind:incoming.kind,skillId:incoming.skillId}
    visitStatusHandlers(source,(handler,status,name)=>{
      if(handler.onAttackLanded!==undefined) handler.onAttackLanded({step,self:source,name,status},out)
    })
    passiveAttackLanded(step,source,target,out)
  }
  // battle.cpp:345-354: a monster that was hit looks at the skill lines that wait for it.
  monsterHit(step,source,target,incoming,taken)
  return taken
}

function takeHp(step:FightStep,source:Combatant,target:Combatant,amount:number):number {
  const taken = Math.min(Math.max(0,Math.trunc(amount)), target.hp)
  if (taken <= 0) return 0
  target.hp -= taken
  recordDamage(step, source, target, taken)
  visitHpTakenHandlers(target,(handler,status,name)=>handler.onHpTaken?.({step,self:target,status,name},source,taken))
  breakCast(step, target)
  // Reference status.yml RemoveOnDamaged flags are shared by Freeze, Stone, Sleep and later skills.
  endStatuses(step,target,Object.keys(target.statuses).filter((name)=>step.data.status(name)?.flags.includes('RemoveOnDamaged')))

  // Endure lasts for 7 hits by anything that is not a player (status.cpp:1583-1589).
  const endure = target.statuses[STATUS.endure]
  if (endure?.hitsLeft !== undefined && source.kind !== 'player' && target.hp > 0) {
    if (endure.hitsLeft <= 1) endStatuses(step, target, [STATUS.endure])
    else target.statuses = { ...target.statuses, [STATUS.endure]: { ...endure, hitsLeft: endure.hitsLeft - 1 } }
  }
  return taken
}

/** battle_fix_damage: redirect/reflect already calculated damage, without recursively applying protections. */
export function fixedHit(step:FightStep,source:Combatant,target:Combatant,amount:number,skillId:number):number {
  if(target.hp<=0||amount<=0)return 0
  const taken=takeHp(step,source,target,amount)
  step.events?.push({kind:'skillDamage',atMs:step.atMs,partyId:step.partyId,sourceId:source.id,targetId:target.id,skillId,outcome:taken>0?'hit':'miss',damage:amount,hits:1,targetHp:target.hp,killed:target.hp<=0})
  if(target.hp<=0)reportDeath(step,target)
  return taken
}

/** When the fighter has just died: it leaves the schedule, the death is reported, and attackers turn elsewhere. */
export function reportDeath(step: FightStep, fighter: Combatant): void {
  if (fighter.hp > 0) return
  delete step.enc.next[fighter.id]
  delete fighter.casting
  delete fighter.spheres
  delete fighter.sphereEndsAtMs
  endDevotionsFrom(step,fighter.id)
  endStatuses(step,fighter,Object.keys(fighter.statuses).filter((name)=>!step.data.status(name)?.flags.includes('NoRemoveOnDead')),'death')
  step.events?.push({ kind: 'death', atMs: step.atMs, partyId: step.partyId, id: fighter.id })
  countAttackers(step.enc, step.data)
  monsterDied(step, fighter)
}

/**
 * Being hit breaks a cast that can be interrupted, unless gear protects it (`unit_skillcastcancel`,
 * unit.cpp:3405-3431). Nothing was paid yet, and the caster may act again at once.
 */
function breakCast(step: FightStep, target: Combatant): void {
  const cast = target.casting
  if (cast === undefined || target.hp <= 0) return
  if ((cast.interruptible ?? step.data.skill(cast.skillId)?.castInterruptible) === false) return
  if (target.kind === 'player' && hasBonus(target.bonuses, 'uninterruptibleCast')) return
  delete target.casting
  if((target.skills?.[278] ?? 0)>0)refit(step,target)
  step.enc.next[target.id] = step.atMs
  step.events?.push({ kind: 'castCancel', atMs: step.atMs, partyId: step.partyId, sourceId: target.id, skillId: cast.skillId })
  if (target.kind === 'monster') monsterCastBroken(step, target, cast)
}

/** Keeps `damageBy` (players hitting a monster) and `tankedBy` (a monster hitting players). */
function recordDamage(step: FightStep, source: Combatant, target: Combatant, taken: number): void {
  const sourceIsPlayerSide = isOnPlayerSide(step.enc, source)
  const records = sourceIsPlayerSide ? step.enc.damageBy : step.enc.tankedBy
  const monsterId = sourceIsPlayerSide ? target.id : source.id
  const characterId = sourceIsPlayerSide ? source.id : target.id
  const record = (records[monsterId] ??= {})
  record[characterId] = (record[characterId] ?? 0) + taken
}
