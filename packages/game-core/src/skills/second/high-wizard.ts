import type {GameData} from '../../data/game-data.ts'
import type {Combatant,Encounter} from '../../state/types.ts'
import {registerSkill} from '../registry.ts'
import {registerPassive} from '../passives.ts'
import {statusSkill,miscDamage,firstUnitPassAt} from '../generic.ts'
import {weaponHit,magicHit,enemiesOf,itemRequirements} from '../pipeline.ts'
import {applyStatus} from '../../statuses/engine.ts'
import {endStatuses} from '../../fight/status-changes.ts'
import {statusEntry} from '../../statuses/registry.ts'
import {registerZone,placeZone,removeZone,allowUnitHit} from '../zones.ts'
import {skillLevel} from '../level.ts'
import '../../statuses/jobs/high-wizard.ts'

// ref: status.cpp:3355-3356; skill.cpp:1750-1756. Splash attacks count if their target type is Attack.
registerPassive(364,{bonuses:level=>[{kind:'maxSpPercent',percent:2*level}],onSkillKill(ctx,target,level){
  if(ctx.skill.type==='Magic'&&ctx.skill.targetType!=='Ground'&&ctx.skill.targetType!=='Self'&&ctx.caster.hp>0)
    ctx.caster.sp=Math.min(ctx.caster.maxSp,ctx.caster.sp+Math.trunc(target.level*(95+15*level)/100))
}})
// ref: battle.cpp:4150 sets BDMG_MAGIC within the weapon pipeline, with forced Neutral at 3693-3698.
registerSkill(365,{use(ctx){if(ctx.target!==null)weaponHit(ctx,ctx.target,{ratioPercent:100,matkBase:true})}})
statusSkill(366)
// ref: mage/napalmvulcan.cpp:13-25; battle.cpp:5975-5980 divides the MATK roll before the ratio.
registerSkill(400,{use(ctx){const targets=enemiesOf(ctx),splitAmong=targets.length;for(const target of targets){
  if(magicHit(ctx,target,{ratioPercent:125,splitAmong})>0&&target.hp>0)applyStatus(ctx.step,target,'Curse',{source:ctx.caster,level:ctx.level,durationMs:skillLevel(ctx.skill.duration2,ctx.level) ?? 0,ratePer10000:5*ctx.level*100})
}}})
/** The oldest ground effect an enemy of the caster has down. */
function hostileZone(enc:Encounter,caster:Combatant,data:GameData|undefined):NonNullable<Encounter['zones']>[number]|undefined {
  const enemies=enc.players.includes(caster)?enc.monsters:enc.players
  return enc.zones?.find(zone=>enemies.some(enemy=>enemy.id===zone.ownerId)&&(data===undefined||data.skill(zone.skillId)?.unit!=null))
}
// ref: mage/ganbantein.cpp:15-26; plan maps successful cell removal to the oldest hostile terrain zone.
// Repair after 0.3.0: a rule passes it over while no enemy has a ground effect down; it was cast at nothing all day.
registerSkill(483,{usableOn:(caster,_target,enc,_level,_selected,data)=>caster.kind!=='player'||enc===undefined||hostileZone(enc,caster,data)!==undefined,use(ctx){
  if(ctx.rng.int(0,99)>=80){for(const item of itemRequirements(ctx.skill,ctx.level,ctx.caster))ctx.refundItem?.(item.itemId,item.amount);return}
  const zone=hostileZone(ctx.enc,ctx.caster,ctx.data)
  if(zone!==undefined)removeZone(ctx.step,zone.id,'removed')
}})
// ref: mage/gravitationfield.cpp:29-37; battle.cpp:6418-6426; skill.cpp:6597-6600,6789-6826.
registerZone(484,{
  onEnter(ctx,target){applyStatus(ctx.step,target,'Gravitation',{source:ctx.caster,level:ctx.level,durationMs:ctx.zone.endsAtMs-ctx.nowMs,ratePer10000:10000,vals:[50*ctx.level,0,Number(ctx.zone.id.slice(1))]})},
  tick(ctx){
    const channel=statusEntry(ctx.caster.statuses,'Gravitation')?.[1]
    if(ctx.caster.hp<=0||channel?.vals?.[2]!==Number(ctx.zone.id.slice(1))){removeZone(ctx.step,ctx.zone.id,'removed');return}
    for(const target of enemiesOf(ctx))if(allowUnitHit(ctx,target))miscDamage(ctx,target,target.mobId===1288?400:200+200*ctx.level,{ignoreFlee:true})
  },
  end(ctx){for(const target of [...ctx.enc.players,...ctx.enc.monsters]){const entry=statusEntry(target.statuses,'Gravitation');if(entry?.[1].vals?.[2]===Number(ctx.zone.id.slice(1)))endStatuses(ctx.step,target,[entry[0]])}}
})
registerSkill(484,{use(ctx){
  const duration=skillLevel(ctx.skill.duration1,ctx.level) ?? 0,interval=ctx.skill.unit?.intervalMs ?? 1000
  const zone=placeZone(ctx.step,{skillId:484,level:ctx.level,ownerId:ctx.caster.id,side:ctx.enc.players.includes(ctx.caster)?'monsters':'party',covers:'all',targetId:null,row:null,endsAtMs:ctx.nowMs+duration,tickMs:interval,nextTickAtMs:firstUnitPassAt(ctx.nowMs,duration),hitsLeft:null})
  if(zone!==null)applyStatus(ctx.step,ctx.caster,'Gravitation',{source:ctx.caster,level:ctx.level,durationMs:duration,ratePer10000:10000,vals:[50*ctx.level,1,Number(zone.id.slice(1))],noRateDef:true,noTickDef:true})
}})
