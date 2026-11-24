import { damageLogKey } from '../companions/ids.ts'
import { hasBonus } from '../equipment/bonus-set.ts'
import type { Combatant } from '../state/types.ts'
import { STATUS } from '../statuses/buffs.ts'
import { onMemberDown } from './monster-target.ts'
import { endStatuses,refit } from './status-changes.ts'
import { countAttackers, isOnPlayerSide } from './targeting.ts'
import type { FightStep } from './world.ts'
import { zoneHit } from '../skills/zones.ts'
import { noStatuses, visitStatusHandlers, visitHpTakenHandlers,visitBeforeHitHandlers, type IncomingHit } from '../statuses/registry.ts'
import {endDevotionsFrom} from '../statuses/devotion.ts'
import {passiveAttackLanded} from '../skills/passives.ts'
import {monsterCastBroken,monsterDied,monsterHit} from '../skills/monster-ai.ts'

/**
 * Takes damage off a fighter's HP and returns what it really lost: a blow cannot take more HP than is left
 * (status_damage, status.cpp:1534). Keeps the damage records, breaks the target's cast and counts the hit against
 * its Endure. Does not report the death: the caller reports its own event first, then calls `reportDeath`.
 * `hit`: the whole blow; one with a `skillId` is a skill's, which a monster's damage log does not keep as tanking.
 * Fighters without statuses skip the status passes (the common case: these run on every blow).
 */
export function hurt(step: FightStep, source: Combatant, target: Combatant, damage: number, hit?:IncomingHit): number {
  if(target.hp<=0) return 0
  const incoming:IncomingHit=hit ?? {sourceId:source.id,amount:damage,kind:'weapon',ranged:source.attackRangeCells>3,skillId:null,blocked:false}
  if(incoming.element!==undefined&&!noStatuses(target.statuses))visitBeforeHitHandlers(target,(handler,status,name)=>handler.onBeforeHit?.({step,self:target,status,name},incoming))
  if(damage<=0)return 0
  const bypass=incoming.skillId===367||incoming.skillId===484 // Pre-renewal Pressure/Gravitation (battle.cpp:1704).
  let resolved:IncomingHit=incoming
  // Reference order: Lex Aeterna / Assumptio (battle_calc_damage), then Kyrie, then Safety Wall / Pneuma, then the
  // other blocking statuses (battle_status_block_damage, battle.cpp:1291,1440,1475,1521).
  const statusPass=(early:boolean)=>visitStatusHandlers(target,(handler,status,name)=>{
    if(!resolved.blocked&&handler.onDamageTaken!==undefined&&(handler.beforeCellProtection===true)===early) resolved=handler.onDamageTaken({step,self:target,name,status},resolved)
  })
  if(!bypass){
    if(!noStatuses(target.statuses))statusPass(true)
    if(!resolved.blocked)resolved=zoneHit(step,target,resolved)
    if(!noStatuses(target.statuses))statusPass(false)
  }
  Object.assign(incoming,resolved)
  incoming.amount=Math.max(Math.trunc(resolved.blocked?0:resolved.amount),0)
  const taken=takeHp(step,source,target,incoming.amount,incoming.skillId!==null)
  if(source.hp>0&&taken>0){
    const out={targetId:target.id,amount:taken,kind:incoming.kind,skillId:incoming.skillId}
    if(!noStatuses(source.statuses)) visitStatusHandlers(source,(handler,status,name)=>{
      if(handler.onAttackLanded!==undefined) handler.onAttackLanded({step,self:source,name,status},out)
    })
    passiveAttackLanded(step,source,target,out)
  }
  // battle.cpp:345-354: a monster that was hit looks at the skill lines that wait for it.
  monsterHit(step,source,target,incoming,taken)
  return taken
}

/** `bySkill`: a skill's blow, which a monster's damage log does not keep as tanking (`recordDamage`). */
function takeHp(step:FightStep,source:Combatant,target:Combatant,amount:number,bySkill:boolean):number {
  const taken = Math.min(Math.max(0,Math.trunc(amount)), target.hp)
  if (taken <= 0) return 0
  target.hp -= taken
  recordDamage(step, source, target, taken, bySkill)
  if(!noStatuses(target.statuses)) visitHpTakenHandlers(target,(handler,status,name)=>handler.onHpTaken?.({step,self:target,status,name},source,taken))
  breakCast(step, target)
  // Reference status.yml RemoveOnDamaged flags are shared by Freeze, Stone, Sleep and later skills.
  if(!noStatuses(target.statuses)) endStatuses(step,target,Object.keys(target.statuses).filter((name)=>step.data.status(name)?.flags.includes('RemoveOnDamaged')))

  // Endure lasts for 7 hits by anything that is not a player (status.cpp:1583-1589).
  const endure = target.statuses[STATUS.endure]
  if (endure?.hitsLeft !== undefined && source.kind !== 'player' && target.hp > 0) {
    if (endure.hitsLeft <= 1) endStatuses(step, target, [STATUS.endure])
    else target.statuses = { ...target.statuses, [STATUS.endure]: { ...endure, hitsLeft: endure.hitsLeft - 1 } }
  }
  return taken
}

/**
 * battle_fix_damage: redirect/reflect already calculated damage, without recursively applying protections.
 * `bySkill`: whether the reference passes a skill id to the damage log (default: any `skillId` but 0).
 */
export function fixedHit(step:FightStep,source:Combatant,target:Combatant,amount:number,skillId:number,bySkill=skillId!==0):number {
  if(target.hp<=0||amount<=0)return 0
  const taken=takeHp(step,source,target,amount,bySkill)
  step.events?.push({kind:'skillDamage',atMs:step.atMs,partyId:step.partyId,sourceId:source.id,targetId:target.id,skillId,outcome:taken>0?'hit':'miss',damage:amount,hits:1,targetHp:target.hp,killed:target.hp<=0})
  if(target.hp<=0)reportDeath(step,target)
  return taken
}

/**
 * When the fighter has just died: it leaves the schedule and the death is reported. A character pays the death
 * penalty at once (through the world, which reports what it lost), and the monsters that went for it lose their
 * target. A monster's exp and drops are paid at once through the world (`FightWorld.killed`, as `mob_dead` does,
 * mob.cpp:2986-3229) to the members alive at this moment, who are noted in `livingAtKill`: an entry there means
 * the kill was paid, so it is paid exactly once whatever is saved and loaded between. Attackers turn elsewhere.
 */
export function reportDeath(step: FightStep, fighter: Combatant): void {
  if (fighter.hp > 0) return
  const enc = step.enc
  delete enc.next[fighter.id]
  delete fighter.casting
  delete fighter.spheres
  delete fighter.sphereEndsAtMs
  endDevotionsFrom(step,fighter.id)
  endStatuses(step,fighter,Object.keys(fighter.statuses).filter((name)=>!step.data.status(name)?.flags.includes('NoRemoveOnDead')),'death')
  step.events?.push({ kind: 'death', atMs: step.atMs, partyId: step.partyId, id: fighter.id })
  if (isOnPlayerSide(enc, fighter)) {
    const lost = fighter.kind === 'player' ? (step.world?.died?.(fighter.id) ?? null) : null
    if (lost !== null) step.events?.push({ kind: 'expLoss', atMs: step.atMs, characterId: fighter.id, base: lost.base, job: lost.job })
    onMemberDown(step, fighter.id)
    // Stage 6 Task 4: a dead companion leaves, and so do the companions of a dead member (companions/combatant.ts).
    if (step.world?.companions !== undefined) step.companionsChanged = true
  } else {
    // Companions take no share (stage 6 Task 4): only the members alive now are noted.
    const living = enc.players.filter((player) => player.hp > 0 && player.kind === 'player').map((player) => player.id)
    if (enc.livingAtKill?.[fighter.id] === undefined && step.world?.killed?.(step, fighter, living) === true) {
      enc.livingAtKill = { ...enc.livingAtKill, [fighter.id]: living }
    }
  }
  countAttackers(enc, step.data, step.atMs)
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

/**
 * Keeps `damageBy` (players hitting a monster) and `tankedBy` (a monster hitting players), under the key of the
 * reference's damage log (`damageLogKey`): a mercenary's on its owner, a homunculus's on `${owner}:hom`.
 */
function recordDamage(step: FightStep, source: Combatant, target: Combatant, taken: number, bySkill: boolean): void {
  const sourceIsPlayerSide = isOnPlayerSide(step.enc, source)
  // A monster's blow is logged as tanking only when it is a normal attack (`skill_id == 0`, status.cpp:1671);
  // players' skill damage is logged as any damage (mob_damage).
  if (!sourceIsPlayerSide && bySkill) return
  const records = sourceIsPlayerSide ? step.enc.damageBy : step.enc.tankedBy
  const monsterId = sourceIsPlayerSide ? target.id : source.id
  const characterId = damageLogKey(sourceIsPlayerSide ? source : target)
  const record = (records[monsterId] ??= {})
  record[characterId] = (record[characterId] ?? 0) + taken
}
