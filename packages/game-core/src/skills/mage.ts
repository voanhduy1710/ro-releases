import {skillLevel} from './level.ts'
import { SKILL } from './ids.ts'
import { enemiesOf, itemNeed, magicHit } from './pipeline.ts'
import { registerPassive, registerSkill } from './registry.ts'
import type { SkillHandler } from './registry.ts'
import {ratioSkill,groundDamageSkill,statusSkill} from './generic.ts'
import {applyStatus} from '../statuses/engine.ts'
import {placeZone,registerZone,updateZone,removeZone,knockBack,type ZoneContext} from './zones.ts'
import {distanceCells} from '../fight/approach.ts'
import type {Combatant} from '../state/types.ts'
import '../statuses/jobs/mage.ts'

/**
 * Mage skills (reference/src/map/skills/mage/). Hit count, element, SP, cast time and delay of every level come
 * from `skills.json`; only the damage ratio is here.
 */

/** Increase SP Recovery: faster SP regeneration while sitting (rules/rest.ts) and more from SP items (items/consumables.ts). */
registerPassive(SKILL.MG_SRECOVERY)

/**
 * Napalm Beat: 70% + 10% per level of Ghost magic to every monster in the fight, the damage divided by how many
 * there are (napalmbeat.cpp:9-11; the split is battle.cpp:5975-5980).
 */
registerSkill(SKILL.MG_NAPALMBEAT, {
  use(ctx) {
    const enemies = enemiesOf(ctx)
    for (const enemy of enemies) magicHit(ctx, enemy, { ratioPercent: 70 + 10 * ctx.level, splitAmong: enemies.length })
  }
})

/** Soul Strike: 100% per hit, one hit for every two levels; + 5% per level against the Undead element (soulstrike.cpp:11-16). */
registerSkill(SKILL.MG_SOULSTRIKE, {
  use(ctx) {
    if (ctx.target === null) return
    magicHit(ctx, ctx.target, { ratioPercent: 100 + (ctx.target.element === 'Undead' ? 5 * ctx.level : 0) })
  }
})

/** The three bolts: 100% per hit, one hit per level, in the element of the skill (firebolt.cpp:12-24 adds nothing without a status). */
const bolt: SkillHandler = {
  use(ctx) {
    if (ctx.target !== null) magicHit(ctx, ctx.target, { ratioPercent: 100 })
  }
}
registerSkill(SKILL.MG_COLDBOLT, bolt)
registerSkill(SKILL.MG_FIREBOLT, bolt)
registerSkill(SKILL.MG_LIGHTNINGBOLT, bolt)

/**
 * Fire Ball: 70% + 10% per level to every monster in the fight (fireball.cpp:11-19). The reference gives monsters
 * at the edge of the blast three quarters; without positions everyone is at its centre.
 */
registerSkill(SKILL.MG_FIREBALL, {
  use(ctx) {
    for (const enemy of enemiesOf(ctx)) magicHit(ctx, enemy, { ratioPercent: 70 + 10 * ctx.level })
  }
})

/** Thunderstorm: 80% per hit, one hit per level, to every monster in the fight (thunderstorm.cpp:16-21). */
groundDamageSkill(SKILL.MG_THUNDERSTORM,{ratio:()=>80})

// ref: mage/sight.cpp; status.cpp:11285-11291,14202-14219. Reveal is a periodic area check.
statusSkill(10)
// ref: skill.cpp:5785-5789; each pre-renewal Safety Wall blocks level+1 short hits.
registerSkill(12,{use(ctx){
  const target=ctx.target ?? ctx.caster
  placeZone(ctx.step,{skillId:12,level:ctx.level,ownerId:ctx.caster.id,side:ctx.enc.players.includes(target)?'party':'monsters',covers:'one',targetId:target.id,row:null,
    endsAtMs:ctx.nowMs+(skillLevel(ctx.skill.duration1,ctx.level) ?? 0),tickMs:null,nextTickAtMs:null,hitsLeft:ctx.level+1})
}})
// ref: mage/frostdiver.cpp:14-15,27; raw freeze chance is min(35+3*level,60+level).
ratioSkill(15,{ratio:level=>100+10*level,inflict:{status:'Freeze',ratePer10000:level=>Math.min(35+3*level,60+level)*100}})
// ref: mage/stonecurse.cpp:33-47; status.cpp StoneWait subtracts the wait from the total petrification time.
registerSkill(16,{use(ctx){
  if(ctx.target===null)return
  const wait=skillLevel(ctx.skill.duration1,ctx.level) ?? 0,total=skillLevel(ctx.skill.duration2,ctx.level) ?? 0
  const applied=applyStatus(ctx.step,ctx.target,'StoneWait',{source:ctx.caster,level:ctx.level,durationMs:wait,ratePer10000:(20+4*ctx.level)*100,vals:[Math.max(1,total-wait)]})
  // stonecurse.cpp:44 (SKILL_NOCONSUME_REQ): give back what was paid, which itemNeed may have waived (Into the Abyss).
  if(!applied&&ctx.level>5)for(const item of ctx.skill.requires.items)if(item.level===null||item.level===ctx.level){
    const paid=itemNeed(ctx.caster,ctx.skill,item.itemId,item.amount)
    if(paid>0)ctx.refundItem?.(item.itemId,paid)
  }
}})

function approaching(ctx:ZoneContext,target:Combatant):boolean {
  return target.hp>0&&target.attackRangeCells<=3&&distanceCells(ctx.enc,target,ctx.nowMs,ctx.data)>target.attackRangeCells
}
// Fire and Undead element fighters walk through (skill.cpp:2966-2970; battle_check_undead with undead_detect_type 0
// checks the element only).
function burst(ctx:ZoneContext,target:Combatant):boolean {return target.element==='Fire'||target.element==='Undead'||(target.mobId!==null&&ctx.data.mob(target.mobId)?.immunities.knockback===true)}
function wallHit(ctx:ZoneContext,target:Combatant):void {
  const zone=ctx.enc.zones?.find(z=>z.id===ctx.zone.id),left=zone?.hitsLeft ?? 0
  if(left<=0)return
  const dealt=magicHit(ctx,target,{ratioPercent:50})
  if(dealt>0&&!burst(ctx,target))knockBack(ctx.step,target,skillLevel(ctx.skill.knockback,ctx.level) ?? 2)
  if(left<=1)removeZone(ctx.step,ctx.zone.id,'used');else updateZone(ctx.enc,ctx.zone.id,{hitsLeft:left-1})
}
// ref: skill.cpp:5791-5795,6901-6917; mage/firewall.cpp:19. Abstract wall movement is the plan default.
registerZone(18,{
  onEnter(ctx,target){if(approaching(ctx,target)&&burst(ctx,target))while(target.hp>0&&ctx.enc.zones?.some(z=>z.id===ctx.zone.id))wallHit(ctx,target)},
  tick(ctx){const target=enemiesOf(ctx).find(enemy=>approaching(ctx,enemy));if(target!==undefined)wallHit(ctx,target)}
})
registerSkill(18,{use(ctx){const interval=ctx.skill.unit?.intervalMs ?? 20;placeZone(ctx.step,{skillId:18,level:ctx.level,ownerId:ctx.caster.id,side:ctx.enc.players.includes(ctx.caster)?'monsters':'party',covers:'all',targetId:null,row:null,
  endsAtMs:ctx.nowMs+(skillLevel(ctx.skill.duration1,ctx.level) ?? 0),tickMs:interval,nextTickAtMs:ctx.nowMs+interval,hitsLeft:4+ctx.level})}})
// ref: battle.cpp:1879-1894, pre-renewal weapon-only Energy Coat.
statusSkill(157)
