import {skillLevel} from '../level.ts'
import {registerSkill} from '../registry.ts'
import {registerPassive} from '../passives.ts'
import {ratioSkill,statusSkill,firstUnitPassAt} from '../generic.ts'
import {weaponHit,enemiesOf,reportSkillDamage} from '../pipeline.ts'
import {applyStatus} from '../../statuses/engine.ts'
import {statusEntry} from '../../statuses/registry.ts'
import {inheritAll} from '../../statuses/devotion.ts'
import {placeZone,registerZone} from '../zones.ts'
import {magicalDamage} from '../../combat/magical.ts'
import type {Combatant,Encounter} from '../../state/types.ts'
import '../../statuses/jobs/crusader.ts'
import './knight.ts'

// ref: status.cpp:3150-3151,4676-4677; flat HP before rates, Holy resistance shares the gear table.
registerPassive(248,{bonuses:level=>[{kind:'maxHp',value:200*level},{kind:'damageReductionFromElement',element:'Holy',percent:5*level}]})
// ref: swordman/smite.cpp:11-17.
ratioSkill(250,{ratio:level=>100+20*level,inflict:{status:'Stun',ratePer10000:level=>(15+5*level)*100}})
// ref: swordman/holycross.cpp:22,26-27; negative hitCount in the DB is one total displayed as two hits.
ratioSkill(253,{ratio:level=>100+35*level,inflict:{status:'Blind',ratePer10000:level=>3*level*100}})
// ref: swordman/skill_factory_swordman.cpp CR_AUTOGUARD/CR_DEFENDER/CR_SHRINK StatusSkillImpl(...,true).
for(const id of [249,257,1002])statusSkill(id,{toggle:true})
// ref: swordman/shieldreflect.cpp:11-27; status.cpp:11060-11062.
statusSkill(252)
statusSkill(258)

// ref: battle.cpp:4058-4077,3393-3418; shieldboomerang.cpp:16-18. Defense precedes ratio.
registerSkill(251,{use(ctx){
  if(ctx.target===null)return
  const shield=ctx.step.world?.shield?.(ctx.caster.id)
  const player=ctx.caster.kind==='player'
  const base=ctx.caster.baseAtk+(!player?ctx.caster.atkMax:shield===null||shield===undefined?0:Math.trunc(shield.weight/10)+4*shield.refine)
  weaponHit(ctx,ctx.target,{ratioPercent:100+30*ctx.level,fixedDamage:base,defenseBeforeRatio:player})
}})

const crusader=(fighter:Combatant)=>fighter.job==='Crusader'||fighter.job==='Paladin'
// ref: swordman/resistantsouls.cpp:18-26; Crusaders cannot receive Providence, including self.
registerSkill(256,{usableOn:(_caster,target)=>target.kind==='player'&&!crusader(target),use(ctx){
  if(ctx.target!==null&&ctx.target.kind==='player'&&!crusader(ctx.target))applyStatus(ctx.step,ctx.target,'Providence',{source:ctx.caster,level:ctx.level,durationMs:skillLevel(ctx.skill.duration1,ctx.level) ?? 0,ratePer10000:10000})
}})
/** Max base-level gap between Devotion's caster and target. ref: conf/battle/skill.conf:206, battle.cpp:8469 (default 10), used by swordman/sacrifice.cpp:32 and mercenary/mercenary_sacrifice.cpp:29. */
const DEVOTION_LEVEL_DIFFERENCE=10
// ref: swordman/sacrifice.cpp:24-72.
// usableOn also refuses an ally devoted by another Crusader, and a new ally once min(level, 5) are devoted, so a rule
// does not spend SP on a cast that does nothing (sacrifice.cpp:30-53).
registerSkill(255,{usableOn:(caster,target,enc,level)=>target.kind==='player'&&target.id!==caster.id&&!crusader(target)&&Math.abs(caster.level-target.level)<=DEVOTION_LEVEL_DIFFERENCE&&devotionSlotFor(caster,target,enc,level),use(ctx){
  const target=ctx.target
  if(target===null||target.kind!=='player'||target.id===ctx.caster.id||crusader(target)||Math.abs(target.level-ctx.caster.level)>DEVOTION_LEVEL_DIFFERENCE)return
  const old=statusEntry(target.statuses,'Devotion')?.[1]
  if(old!==undefined&&old.sourceId!==ctx.caster.id)return
  const devoted=ctx.enc.players.filter(f=>statusEntry(f.statuses,'Devotion')?.[1].sourceId===ctx.caster.id)
  if(old===undefined&&devoted.length>=Math.min(ctx.level,5))return
  if(applyStatus(ctx.step,target,'Devotion',{source:ctx.caster,level:ctx.level,durationMs:skillLevel(ctx.skill.duration2,ctx.level) ?? 0,ratePer10000:10000}))inheritAll(ctx.step,ctx.caster,target)
}})

// ref: grandcross.cpp:23-35; battle.cpp:6172-6204,6245-6257; skill.cpp:6246-6248 (three ticks).
registerZone(254,{tick(ctx){
  for(const target of [...enemiesOf(ctx),ctx.caster]){
    if(target.hp<=0)continue
    const damage=magicalDamage(ctx.caster,target,{skillId:254,level:ctx.level,ratioPercent:100+40*ctx.level,hits:1,element:'Holy',hybridPhysical:true},ctx.rng,ctx.data)
    reportSkillDamage(ctx,target,true,damage,'magic')
    if(target!==ctx.caster&&target.kind!=='player'&&(target.race==='Demon'||target.element==='Undead'))applyStatus(ctx.step,target,'Blind',{source:ctx.caster,level:ctx.level,durationMs:skillLevel(ctx.skill.duration2,ctx.level) ?? 0,ratePer10000:10000})
  }
}})
registerSkill(254,{use(ctx){
  const interval=ctx.skill.unit?.intervalMs ?? 300,duration=skillLevel(ctx.skill.duration1,ctx.level) ?? 950
  placeZone(ctx.step,{skillId:254,level:ctx.level,ownerId:ctx.caster.id,side:ctx.enc.players.includes(ctx.caster)?'monsters':'party',covers:'all',targetId:null,row:null,
    endsAtMs:ctx.nowMs+duration,tickMs:interval,nextTickAtMs:firstUnitPassAt(ctx.nowMs,duration),hitsLeft:null})
}})

/** Room for this ally under the caster's Devotion: not someone else's, and a free slot unless already the caster's. */
function devotionSlotFor(caster:Combatant,target:Combatant,enc:Encounter|undefined,level:number|undefined):boolean {
  const old=statusEntry(target.statuses,'Devotion')?.[1]
  if(old!==undefined)return old.sourceId===caster.id
  if(enc===undefined||level===undefined)return true
  return enc.players.filter(f=>statusEntry(f.statuses,'Devotion')?.[1].sourceId===caster.id).length<Math.min(level,5)
}
