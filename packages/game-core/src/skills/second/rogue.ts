import {registerSkill,type SkillContext} from '../registry.ts'
import {registerPassive} from '../passives.ts'
import {enemiesOf,weaponHit} from '../pipeline.ts'
import {stealItem,STOLEN_COIN} from '../thief.ts'
import {applyStatus,hasStatus} from '../../statuses/engine.ts'
import {endStatuses} from '../../fight/status-changes.ts'
import {pickTarget} from '../../fight/targeting.ts'
import type {Combatant} from '../../state/types.ts'
import '../../statuses/jobs/rogue.ts'

/** Rogue skills (reference/src/map/skills/thief/ and skill.cpp). */

// ref: skill.cpp:1376-1383: a normal attack (not a bow's) that lands on a monster tries Steal at the learned Steal
// level when (Gank level x 15 + 55) + Steal level x 10 > rnd() % 1000.
registerPassive(210,{attackLanded(level,step,self,target,hit){
  if(hit.skillId!==null||hit.kind!=='weapon'||target.kind!=='monster'||self.weapon.type==='Bow') return
  const steal=self.skills?.[50] ?? 0
  if(level*15+55+steal*10>step.rng.int(0,999)) stealItem(step,self,target,steal)
}})

// ref: thief/mug.cpp:13-38; skill.cpp:4664-4667. Monsters only, never one that is status immune or already mugged.
registerSkill(211,{
  usableOn:(_caster,target)=>target.kind==='monster'&&((target.stolen ?? 0)&STOLEN_COIN)===0,
  use(ctx){
    const target=ctx.target
    if(target===null||target.kind!=='monster'||target.mobId===null||((target.stolen ?? 0)&STOLEN_COIN)!==0) return
    if(ctx.data.mob(target.mobId)?.immunities.statusEffects!==false) return
    const rate=10*ctx.level+Math.trunc(ctx.caster.stats.dex/2)+Math.trunc(ctx.caster.stats.luk/2)+2*(ctx.caster.level-target.level)
    // rnd_chance_official(rate, 1000): rnd_value(0, 20000) % 1000 < rate (common/random.hpp:49-51).
    if(ctx.rng.int(0,20000)%1000>=rate) return
    target.stolen=(target.stolen ?? 0)|STOLEN_COIN
    const amount=ctx.rng.int(8*target.level,10*target.level)+Math.trunc(ctx.level*target.level/10)
    ctx.step.world?.giveZeny?.(amount)
  }
})

/**
 * ref: thief/backstab.cpp:17-23 (pre-renewal 300 + 40 x level, half the bonus with a bow: backstab_bow_penalty yes,
 * conf/battle/skill.conf:235), :37-47 and skill.cpp:4650-4661 (only from behind; ends Hiding first), IgnoreFlee
 * (skill data). The plan has no facing: "behind" is a target that is not aiming at the caster, or a hidden caster.
 */
registerSkill(212,{use(ctx){
  const target=ctx.target
  if(target===null) return
  if(!hasStatus(ctx.caster,'Hiding')&&pickTarget(ctx.enc,target,ctx.data)?.id===ctx.caster.id) return
  endStatuses(ctx.step,ctx.caster,['Hiding'])
  const bonus=200+40*ctx.level
  weaponHit(ctx,target,{ratioPercent:100+(ctx.caster.kind==='player'&&ctx.caster.weapon.type==='Bow'?Math.trunc(bonus/2):bonus),ignoreFlee:true})
}})

// ref: thief/sightlessmind.cpp:12-35 (pre-renewal 100 + 40 x level on every enemy around, Stun (10 + 3 x level)% for
// the first duration and Blind as much for the second, then Hiding ends). Needs Hiding (skill data).
registerSkill(214,{use(ctx){
  const rate=(10+3*ctx.level)*100
  for(const target of enemiesOf(ctx)){
    const outcome={hit:false}
    const dealt=weaponHit(ctx,target,{ratioPercent:100+40*ctx.level,outcome})
    if(!outcome.hit||dealt<=0) continue
    inflict(ctx,target,'Stun',rate,ctx.skill.duration1[ctx.level-1] ?? 0)
    inflict(ctx,target,'Blind',rate,ctx.skill.duration2[ctx.level-1] ?? 0)
  }
  endStatuses(ctx.step,ctx.caster,['Hiding'])
}})
function inflict(ctx:SkillContext,target:Combatant,name:string,ratePer10000:number,durationMs:number):void {
  if(target.hp>0)applyStatus(ctx.step,target,name,{source:ctx.caster,level:ctx.level,durationMs,ratePer10000})
}

type Part='weapon'|'shield'|'armor'|'helm'
const STRIP:Record<Part,{status:string;guard:string}>={
  weapon:{status:'Stripweapon',guard:'Cp_Weapon'},shield:{status:'Stripshield',guard:'Cp_Shield'},
  armor:{status:'Striparmor',guard:'Cp_Armor'},helm:{status:'Striphelm',guard:'Cp_Helm'}
}
/** A player loses only a piece that is there (status.cpp:10373-10433); anyone else always has something to lose. */
function wears(ctx:SkillContext,target:Combatant,part:Part):boolean {
  if(target.kind!=='player') return true
  const character=ctx.step.world?.character(target.id)
  if(character===undefined) return false
  if(part==='weapon') return target.weapon.type!=='Fist'||target.leftWeapon!==null
  if(part==='shield') return (ctx.step.world?.shield?.(target.id) ?? null)!==null
  return (part==='armor'?character.equipment.armor:character.equipment.headTop)!==undefined
}

/**
 * `skill_strip_equip` (skill.cpp:2077-2200): one roll out of 1000 against 50 x (level + 1) + 2 x DEX difference
 * (Full Strip: at least 50 + 20 x level); the strip lasts the first duration + max(1, level + 500 x DEX difference),
 * 15 s more on a monster. Parts under chemical protection are skipped; it fails when nothing is left.
 */
export function stripEquipment(ctx:SkillContext,target:Combatant,parts:readonly Part[],full=false):boolean {
  const dex=ctx.caster.stats.dex-target.stats.dex
  const rate=full?Math.max(50+20*ctx.level,50+20*ctx.level+2*dex):50*(ctx.level+1)+2*dex
  if(ctx.rng.int(0,999)>=rate) return false
  let durationMs=(ctx.skill.duration1[ctx.level-1] ?? 0)+Math.max(1,ctx.level+500*dex)
  if(target.kind!=='player') durationMs+=15000
  let stripped=false
  for(const part of parts){
    const {status,guard}=STRIP[part]
    if(hasStatus(target,guard)||!wears(ctx,target,part)) continue
    if(applyStatus(ctx.step,target,status,{source:ctx.caster,level:ctx.level,durationMs,ratePer10000:10000,noRateDef:true,noTickDef:true})) stripped=true
  }
  return stripped
}
// ref: thief/divestweapon.cpp, divestshield.cpp, divestarmor.cpp, divesthelm.cpp.
const parts:[number,Part][]=[[215,'weapon'],[216,'shield'],[217,'armor'],[218,'helm']]
for(const [id,part] of parts) registerSkill(id,{use(ctx){if(ctx.target!==null)stripEquipment(ctx,ctx.target,[part])}})

// ref: thief/snatch.cpp:10-12 (100 + 30 x level). The plan keeps the damage only: no teleport.
registerSkill(219,{use(ctx){if(ctx.target!==null)weaponHit(ctx,ctx.target,{ratioPercent:100+30*ctx.level})}})

// Compulsion Discount changes shop prices (shop/shop.ts, pc.cpp:5689-5703).
registerPassive(224,{})
// Plagiarism copies skills that hit its holder (skills/plagiarism.ts, called from reportSkillDamage).
registerPassive(225,{})

// ref: thief/closeconfine.cpp:12-17: Closeconfine2 on the target for the first duration (statuses/jobs/rogue.ts).
registerSkill(1005,{use(ctx){
  const target=ctx.target
  if(target!==null&&target.id!==ctx.caster.id)
    applyStatus(ctx.step,target,'Closeconfine2',{source:ctx.caster,level:ctx.level,durationMs:ctx.skill.duration1[ctx.level-1] ?? 0,ratePer10000:10000,noRateDef:true,noTickDef:true})
}})
