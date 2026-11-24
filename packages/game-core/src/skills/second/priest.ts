import type {Combatant,Encounter} from '../../state/types.ts'
import type {SkillContext} from '../registry.ts'
import {registerSkill} from '../registry.ts'
import {registerPassive} from '../passives.ts'
import {statusSkill,firstUnitPassAt} from '../generic.ts'
import {enemiesOf,giveStatus,healFighter,magicHit} from '../pipeline.ts'
import {placeZone,registerZone,removeZone,updateZone,allowUnitHit,knockBack} from '../zones.ts'
import {alliesInArea} from '../area.ts'
import {healAmount} from '../acolyte.ts'
import {applyStatus,hasStatus} from '../../statuses/engine.ts'
import {endStatuses,refit} from '../../fight/status-changes.ts'
import {firstActionAt} from '../../fight/schedule.ts'
import {bonusValue,modifierExactly} from '../../equipment/bonus-set.ts'
import {tuning} from '../../tuning.ts'
import '../../statuses/jobs/priest.ts'
import '../mage.ts'

/** Priest skills (reference/src/map/skills/acolyte/). MG_SRECOVERY and MG_SAFETYWALL come from skills/mage.ts. */

const undead=(f:Combatant)=>f.element==='Undead' // battle_check_undead, undead_detect_type 0 (battle.conf:72)
const undeadOrDemon=(f:Combatant)=>undead(f)||f.race==='Demon'
const sameSide=(enc:Encounter|undefined,a:Combatant,b:Combatant)=>enc===undefined?a.kind===b.kind:enc.players.includes(a)===enc.players.includes(b)
const fallen=(enc:Encounter,caster:Combatant)=>(enc.players.includes(caster)?enc.players:enc.monsters).filter(f=>f!==caster&&f.hp<=0)
/** status_isimmune (status.cpp:9285-9301): a player whose gear takes at least `gtb_sc_immunity` (50)% of magic. */
const immune=(f:Combatant)=>f.kind==='player'&&bonusValue(f.bonuses,'magicImmunityPercent')>=50

/** Delayed effects (skill_addtimerskill) reuse the zone timer, as Jupiter Thunder does; they are not terrain. */
function after(ctx:SkillContext,target:Combatant,delayMs:number):void {
  placeZone(ctx.step,{skillId:ctx.skill.id,level:ctx.level,ownerId:ctx.caster.id,side:ctx.enc.players.includes(target)?'party':'monsters',covers:'one',targetId:target.id,row:null,
    endsAtMs:ctx.nowMs+delayMs,tickMs:null,nextTickAtMs:ctx.nowMs+delayMs,hitsLeft:null})
}

// ref: status.cpp:1983-2023 (status_revive: max HP x percent / 100, at least 1); the member rejoins the fight.
function revive(ctx:SkillContext,target:Combatant,percent:number):boolean {
  if(target.hp>0)return false
  let hp=Math.trunc(target.maxHp*percent/100)
  if(hp>target.maxHp)hp=target.maxHp
  else if(percent>0&&hp===0)hp=1
  target.hp=hp
  refit(ctx.step,target)
  // A member with no character behind it (refit keeps it as is) still takes its turns again.
  if(ctx.step.world?.character(target.id)===undefined)ctx.enc.next[target.id]??=firstActionAt(target,ctx.nowMs)
  ctx.emit({kind:'heal',atMs:ctx.nowMs,partyId:ctx.step.partyId,sourceId:ctx.caster.id,targetId:target.id,skillId:ctx.skill.id,amount:hp,hp:target.hp})
  return true
}
const RESURRECTION_PERCENT=[10,30,50,80]

// ref: battle.cpp:5900-5924 (non-RENEWAL), shared by Turn Undead and Resurrection on the Undead: chance
// 20 x level + LUK + INT + base level + 200 - 200 x HP / max HP, at most 700, of 1000; a status-immune target is
// never taken whole; otherwise base level + INT + 10 x level. The Holy element and cards still apply (IgnoreDefense).
function turnUndead(ctx:SkillContext,target:Combatant):void {
  const s=ctx.caster.stats
  const chance=Math.min(700,20*ctx.level+s.luk+s.int+ctx.caster.level+200-Math.trunc(200*target.hp/target.maxHp))
  const mob=target.mobId===null?undefined:ctx.data.mob(target.mobId)
  const whole=ctx.rng.int(0,999)<chance&&mob?.immunities.statusEffects!==true
  magicHit(ctx,target,{ratioPercent:100,fixedDamage:whole?target.hp:ctx.caster.level+s.int+10*ctx.level})
}

// ref: acolyte/resurrection.cpp:13-56. Design 6.4: a fallen member of the party. Aimed at an ally (an `allyDead`
// rule, stage 4 ally targeting) it revives that one; cast at oneself it revives the first fallen member in party
// order. On an Undead enemy it is Turn Undead.
registerSkill(54,{
  fallenAllies:true,
  usableOn:(caster,target,enc)=>target===caster?enc!==undefined&&fallen(enc,caster).length>0
    :sameSide(enc,caster,target)?target.hp<=0:undead(target),
  use(ctx){
    const target=ctx.target
    if(target===null)return
    if(target!==ctx.caster&&!sameSide(ctx.enc,ctx.caster,target)){if(undead(target))turnUndead(ctx,target);return}
    const member=target.hp<=0?target:fallen(ctx.enc,ctx.caster)[0]
    if(member!==undefined)revive(ctx,member,RESURRECTION_PERCENT[ctx.level-1] ?? 80)
  }
})

// ref: battle.cpp:2366-2369 (pre-renewal mastery: +3 per level with a mace or two-handed mace).
registerPassive(65,{mastery:(level,_self,_target,weapon)=>weapon==='Mace'||weapon==='2hMace'?3*level:0})

// ref: impositiomanus.cpp:23-25 (non-RENEWAL StatusSkillImpl: one target).
statusSkill(66,{on:'target'})
// ref: suffragium.cpp:23-25 (non-RENEWAL StatusSkillImpl); NoTargetSelf in skill_db.
registerSkill(67,{usableOn:(caster,target,enc)=>target!==caster&&sameSide(enc,caster,target),use(ctx){
  if(ctx.target!==null&&ctx.target!==ctx.caster)giveStatus(ctx,ctx.target)
}})
// ref: aspersio.cpp:13-28; skill.cpp:4417-4430 (on an Undead enemy it attacks); battle.cpp:5897-5898 (flat 40).
registerSkill(68,{usableOn:(caster,target,enc)=>sameSide(enc,caster,target)||undead(target),use(ctx){
  const target=ctx.target
  if(target===null)return
  if(sameSide(ctx.enc,ctx.caster,target))giveStatus(ctx,target)
  else if(undead(target))magicHit(ctx,target,{ratioPercent:100,fixedDamage:40})
}})

const ACOLYTE_CLASS=new Set(['Acolyte','Priest','Monk','Acolyte_High','High_Priest','Champion'])
/**
 * ref: skill.cpp:7919-7951 (skill_check_pc_partner_sub): two other living Acolyte-class characters that can cast and
 * hold 10 SP. Standing left and right of the Priest is dropped (plan: ensembleNeedsAdjacent = false).
 */
function benedictioPartners(enc:Encounter,caster:Combatant):Combatant[] {
  // skill.cpp:7947-7951: the CASTER needs 10 SP; a partner only must be able to cast (tsd->sc.cant.cast).
  if(caster.sp<10)return []
  return enc.players.filter(f=>f!==caster&&f.hp>0&&ACOLYTE_CLASS.has(f.job ?? '')&&!hasStatus(f,'Silence')).slice(0,2)
}
// ref: bssacramenti.cpp:13-42; skill.cpp:8021-8026 (each partner pays 10 SP), 9381-9382; battle.cpp:5892-5895 (an
// Undead or Demon target takes the Heal formula at this level, halved). Plan: the 3 x 3 area is the caster's row on
// the party side and, for enemies, every monster (enemyAreaHitsAll).
registerSkill(69,{
  usableOn:(caster,_target,enc)=>enc!==undefined&&benedictioPartners(enc,caster).length>=2,
  use(ctx){
    const partners=benedictioPartners(ctx.enc,ctx.caster)
    if(partners.length<2)return
    // skill.cpp:8021-8026: status_charge takes 10 SP, or nothing from a partner with less (status.cpp:1538-1540, flag&2).
    for(const partner of partners)if(partner.sp>=10)partner.sp-=10
    for(const member of alliesInArea(ctx.enc,ctx.caster,tuning.allyRowRadius))if(!undeadOrDemon(member))giveStatus(ctx,member)
    for(const target of enemiesOf(ctx))if(undeadOrDemon(target))magicHit(ctx,target,{ratioPercent:100,fixedDamage:healAmount(ctx,target,true)})
  }
})

// ref: skill.cpp:539-540 (level x 100, 777 from level 7), 603 (halved as an attack), 632-660 (gear bonuses).
function sanctuaryAmount(ctx:SkillContext,target:Combatant,asAttack:boolean):number {
  let hp=ctx.level>6?777:100*ctx.level
  if(asAttack)hp=Math.trunc(hp/2)
  if(ctx.caster.kind==='player')hp+=Math.trunc(hp*modifierExactly(ctx.caster.bonuses,'skillHealPercent',ctx.skill.id)/100)
  if(target.kind==='player')hp+=Math.trunc(hp*modifierExactly(target.bonuses,'skillHealReceivedPercent',ctx.skill.id)/100)
  return hp
}
// ref: skill.cpp:6919-6942 (heals the hurt, hits Undead/Demon enemies), 5817-5819 (level + 3 hits), 12414-12417 (ends
// when they are used). Plan: a party zone; its monster side only deals damage (the reference also heals a monster
// that is neither Undead nor Demon standing on it; every monster stands on it here, so that half is left out).
registerZone(70,{tick(ctx){
  const own=ctx.enc.players.includes(ctx.caster)?ctx.enc.players:ctx.enc.monsters
  for(const member of own)if(member.hp>0&&member.hp<member.maxHp&&!undeadOrDemon(member)&&allowUnitHit(ctx,member))
    healFighter(ctx,member,immune(member)?0:sanctuaryAmount(ctx,member,false))
  for(const target of enemiesOf(ctx)){
    const left=ctx.enc.zones?.find(z=>z.id===ctx.zone.id)?.hitsLeft ?? 0
    if(left<=0)break
    if(!undeadOrDemon(target)||!allowUnitHit(ctx,target))continue
    if(magicHit(ctx,target,{ratioPercent:100,fixedDamage:sanctuaryAmount(ctx,target,true)})>0){
      knockBack(ctx.step,target,ctx.skill.knockback[ctx.level-1] ?? 0)
      if(left<=1)removeZone(ctx.step,ctx.zone.id,'used');else updateZone(ctx.enc,ctx.zone.id,{hitsLeft:left-1})
    }
  }
}})
registerSkill(70,{use(ctx){
  placeZone(ctx.step,{skillId:70,level:ctx.level,ownerId:ctx.caster.id,side:ctx.enc.players.includes(ctx.caster)?'party':'monsters',covers:'all',targetId:null,row:null,
    endsAtMs:ctx.nowMs+(ctx.skill.duration1[ctx.level-1] ?? 0),tickMs:ctx.skill.unit?.intervalMs ?? 1000,nextTickAtMs:firstUnitPassAt(ctx.nowMs,ctx.skill.duration1[ctx.level-1] ?? 0),hitsLeft:ctx.level+3})
}})

// ref: skill_factory_acolyte.cpp PR_SLOWPOISON StatusSkillImpl; the poison tick reads it.
statusSkill(71,{on:'target'})

// ref: statusrecovery.cpp:13-44; skill.cpp:3752-3754 (an Undead target is blinded 1 s later, rate 100).
const BODY_STATES=['Stone','Freeze','Stun','Sleep','StoneWait']
registerZone(72,{tick(ctx){
  if(ctx.target!==null&&ctx.target.hp>0)applyStatus(ctx.step,ctx.target,'Blind',{source:ctx.caster,level:ctx.level,durationMs:ctx.skill.duration2[ctx.level-1] ?? 0,ratePer10000:10000})
  removeZone(ctx.step,ctx.zone.id,'used')
}})
registerSkill(72,{use(ctx){
  const target=ctx.target
  if(target===null||immune(target))return
  if(undead(target))after(ctx,target,1000)
  else endStatuses(ctx.step,target,BODY_STATES)
}})

// ref: kyrieeleison.cpp:13-16; status.cpp:10332-10335 (never on a monster). The barrier is the Kyrie status.
registerSkill(73,{usableOn:(_caster,target)=>target.kind==='player',use(ctx){
  if(ctx.target!==null&&ctx.target.kind==='player')giveStatus(ctx,ctx.target)
}})
// ref: magnificat.cpp, gloria.cpp: the whole party (splash -1, party_foreachsamemap).
statusSkill(74,{on:'party'})
statusSkill(75,{on:'party'})

// ref: lexdivina.cpp:13-23; skill.cpp:3744-3751 (Silence 1 s later, rate 100, time2), 4688-4697 (an ally only when
// silenced).
registerZone(76,{tick(ctx){
  if(ctx.target!==null&&ctx.target.hp>0)applyStatus(ctx.step,ctx.target,'Silence',{source:ctx.caster,level:ctx.level,durationMs:ctx.skill.duration2[ctx.level-1] ?? 0,ratePer10000:10000})
  removeZone(ctx.step,ctx.zone.id,'used')
}})
registerSkill(76,{usableOn:(caster,target,enc)=>!sameSide(enc,caster,target)||hasStatus(target,'Silence'),use(ctx){
  const target=ctx.target
  if(target===null)return
  if(hasStatus(target,'Silence'))endStatuses(ctx.step,target,['Silence'])
  else after(ctx,target,1000)
}})

// ref: turnundead.cpp:13-18; skill.cpp:4669-4675 (Undead only).
registerSkill(77,{usableOn:(caster,target,enc)=>!sameSide(enc,caster,target)&&undead(target),use(ctx){
  if(ctx.target!==null&&undead(ctx.target))turnUndead(ctx,ctx.target)
}})

// ref: skill_factory_acolyte.cpp PR_LEXAETERNA StatusSkillImpl; status.cpp:10816-10832 (no time limit).
registerSkill(78,{use(ctx){
  if(ctx.target!==null)giveStatus(ctx,ctx.target,Number.MAX_SAFE_INTEGER-ctx.nowMs)
}})

// ref: magnusexorcismus.cpp:13-26 (+30% on Undead/Demon); skill.cpp:6963-6969 (pre-renewal hits only those), the
// imported 3 s NoOverlap interval. The unit timer hits a monster on the cell at once (SKILLUNITTIMER_INTERVAL).
registerZone(79,{tick(ctx){
  for(const target of enemiesOf(ctx))if(undeadOrDemon(target)&&allowUnitHit(ctx,target))magicHit(ctx,target,{ratioPercent:130})
}})
registerSkill(79,{use(ctx){
  placeZone(ctx.step,{skillId:79,level:ctx.level,ownerId:ctx.caster.id,side:ctx.enc.players.includes(ctx.caster)?'monsters':'party',covers:'all',targetId:null,row:null,
    endsAtMs:ctx.nowMs+(ctx.skill.duration1[ctx.level-1] ?? 0),tickMs:ctx.skill.unit?.intervalMs ?? 3000,nextTickAtMs:firstUnitPassAt(ctx.nowMs,ctx.skill.duration1[ctx.level-1] ?? 0),hitsLeft:null})
}})

/** exp.conf:115-120: exp_cost_redemptio 1 (%), exp_cost_redemptio_limit 5. */
const REDEMPTIO_COST=1,REDEMPTIO_LIMIT=5
// ref: redemptio.cpp:13-46 (non-RENEWAL): every fallen member is revived as by Resurrection 3; the caster drops to
// 1 HP and 0 SP and loses (limit - revived) x 1 / limit % of the exp its next level needs (pc_lostexp).
registerSkill(1014,{
  usableOn:(caster,_target,enc)=>enc!==undefined&&fallen(enc,caster).length>0,
  use(ctx){
    let revived=0
    for(const member of fallen(ctx.enc,ctx.caster))if(revive(ctx,member,RESURRECTION_PERCENT[2]!))revived++
    if(revived===0)return
    const world=ctx.step.world,character=world?.character(ctx.caster.id)
    const left=REDEMPTIO_LIMIT-revived
    if(character!==undefined&&left>0){
      const table=ctx.data.expTable(character.job,'base')
      const next=table===undefined||character.baseLevel>=table.maxLevel?0:table.exp[character.baseLevel-1] ?? 0
      const lost=Math.min(character.baseExp,Math.trunc(Math.trunc(next*left*REDEMPTIO_COST/REDEMPTIO_LIMIT)/100))
      if(lost>0){world!.loseBaseExp?.(character.id,lost);ctx.emit({kind:'expLoss',atMs:ctx.nowMs,characterId:character.id,base:lost,job:0})}
    }
    ctx.caster.sp=0
    ctx.caster.hp=1
  }
})
