import {skillLevel} from './level.ts'
import {cannotDodge} from '../combat/hit.ts'
import type {Element} from '@ro-idle/game-data'
import type {Combatant} from '../state/types.ts'
import {registerSkill,type SkillContext} from './registry.ts'
import {enemiesOf,weaponHit,magicHit,reportSkillDamage,skillIsRanged} from './pipeline.ts'
import {applyStatus} from '../statuses/engine.ts'
import {alliesInArea} from './area.ts'
import {knockBack,placeZone,registerZone,removeZone,allowUnitHit,type ZoneContext} from './zones.ts'
import {startPerformance} from './performance.ts'
import {startStatus,endStatuses} from '../fight/status-changes.ts'
import {hasStatus} from '../statuses/engine.ts'
import {tuning} from '../tuning.ts'
import {fleeUnderAttack} from '../combat/hit.ts'
import {elementFix,raceGroups} from '../combat/modifiers.ts'
import {bonusValue,modifierExactly,modifierFor} from '../equipment/bonus-set.ts'

type Infliction={status:string;ratePer10000(level:number,ctx:SkillContext):number;durationMs?(level:number,ctx:SkillContext):number}
type RatioOptions={ratio(level:number,ctx:SkillContext,target:Combatant):number;hitBonus?(level:number):number;inflict?:Infliction;after?(ctx:SkillContext,target:Combatant,dealt:number):void;usableOn?(caster:Combatant,target:Combatant):boolean}
function inflict(ctx:SkillContext,target:Combatant,options:Infliction):void {
  if(target.hp<=0) return
  applyStatus(ctx.step,target,options.status,{source:ctx.caster,level:ctx.level,
    durationMs:options.durationMs?.(ctx.level,ctx) ?? skillLevel(ctx.skill.duration2,ctx.level) ?? 0,
    ratePer10000:options.ratePer10000(ctx.level,ctx)})
}
function ratioHit(ctx:SkillContext,target:Combatant,options:RatioOptions):number {
  const ratioPercent=options.ratio(ctx.level,ctx,target)
  const dealt=ctx.skill.type==='Magic'?magicHit(ctx,target,{ratioPercent}):weaponHit(ctx,target,{ratioPercent,...(options.hitBonus===undefined?{}:{hitPercent:options.hitBonus(ctx.level)})})
  if(dealt>0){
    if(options.inflict!==undefined) inflict(ctx,target,options.inflict)
    knockBack(ctx.step,target,skillLevel(ctx.skill.knockback,ctx.level) ?? 0)
  }
  options.after?.(ctx,target,dealt)
  return dealt
}

/** Ids are the reference ids already used by registry.ts; metadata is read from the supplied context. */
export function ratioSkill(skillId:number,options:RatioOptions):void {
  registerSkill(skillId,{...(options.usableOn===undefined?{}:{usableOn:options.usableOn}),use(ctx){
    const area=(skillLevel(ctx.skill.splashArea,ctx.level) ?? 0)!==0
    for(const target of area?enemiesOf(ctx):ctx.target===null?[]:[ctx.target]) if(options.usableOn?.(ctx.caster,target)!==false)ratioHit(ctx,target,options)
  }})
}

export function statusSkill(skillId:number,options:{status?:string;on?:'self'|'target'|'party';ratePer10000?(level:number):number;toggle?:boolean}={}):void {
  registerSkill(skillId,{use(ctx){
    const name=options.status ?? ctx.skill.status
    if(name===null) return
    if(options.toggle===true&&hasStatus(ctx.caster,name)){endStatuses(ctx.step,ctx.caster,[name]);return}
    const targets=options.on==='party'?alliesInArea(ctx.enc,ctx.caster,tuning.allyPartyRadius):options.on==='target'?(ctx.target===null?[]:[ctx.target]):[ctx.caster]
    for(const target of targets) applyStatus(ctx.step,target,name,{source:ctx.caster,level:ctx.level,durationMs:skillLevel(ctx.skill.duration1,ctx.level) ?? 0,ratePer10000:options.ratePer10000?.(ctx.level) ?? 10000})
  }})
}

/**
 * The skill unit timer runs every 100 ms (`SKILLUNITTIMER_INTERVAL`, skill.cpp:55). A target in a new damage unit
 * is hit on the first pass after placement, as its tick-set entry starts at the current tick
 * (`skill_unitgrouptickset_search`, skill.cpp:6766-6771), then every interval: Lord of Vermilion (1250 ms over
 * 4000 ms) lands 4 waves.
 */
export const SKILL_UNIT_TIMER_MS=100

/**
 * When the skill unit timer first passes a unit placed at `nowMs`: `firstPulseMs` later (one timer pass unless a
 * skill says otherwise). The real first pass comes under 100 ms after placement, so it lands even in a unit whose
 * whole life is 100 ms (Thunderstorm): it is kept a millisecond before such a unit's end, since `tickZonesAt` lets no
 * timed pulse land on the end (expiry is checked first, skill.cpp:12217-12218).
 */
export function firstUnitPassAt(nowMs:number,durationMs:number,firstPulseMs=SKILL_UNIT_TIMER_MS):number {
  return nowMs+Math.max(0,Math.min(firstPulseMs,durationMs-1))
}

export function groundDamageSkill(skillId:number,options:RatioOptions & {side?:'monsters'|'both';firstPulseMs?:number}):void {
  registerZone(skillId,{tick(ctx){
    // A pulse retains its database hit count (Meteor, Vermilion and short Thunderstorm bursts differ).
    for(const target of enemiesOf(ctx)) if(allowUnitHit(ctx,target))ratioHit(ctx,target,options)
  }})
  registerSkill(skillId,{use(ctx){
    const interval=ctx.skill.unit?.intervalMs
    if(interval===undefined||interval<=0) return
    const side=options.side==='both'?'both':ctx.enc.players.includes(ctx.caster)?'monsters':'party'
    placeZone(ctx.step,{skillId,level:ctx.level,ownerId:ctx.caster.id,side,covers:'all',targetId:ctx.target?.id ?? null,row:null,
      endsAtMs:ctx.nowMs+(skillLevel(ctx.skill.duration1,ctx.level) ?? 0),tickMs:interval,nextTickAtMs:firstUnitPassAt(ctx.nowMs,skillLevel(ctx.skill.duration1,ctx.level) ?? interval,options.firstPulseMs),hitsLeft:null})
  }})
}

/** `triggers`: who can set the trap off (a passing target); `effect`: the trap's own effect on each target hit. */
export function trapSkill(skillId:number,options:{damage?(level:number,ctx:SkillContext):number;inflict?:Infliction;area:boolean;triggers?(ctx:SkillContext,target:Combatant):boolean;effect?(ctx:SkillContext,target:Combatant):void}):void {
  registerZone(skillId,{tick(ctx){
    const can=(target:Combatant)=>target.hp>0&&options.triggers?.(ctx,target)!==false
    const selected=ctx.target!==null&&can(ctx.target)?ctx.target:enemiesOf(ctx).find(can)
    if(selected===undefined||selected===null) return
    for(const target of options.area?enemiesOf(ctx):[selected]){
      if(options.damage!==undefined) miscDamage(ctx,target,options.damage(ctx.level,ctx),{ignoreFlee:true})
      if(options.inflict!==undefined) inflict(ctx,target,options.inflict)
      if(target.hp>0) options.effect?.(ctx,target)
    }
    removeZone(ctx.step,ctx.zone.id,'used')
  }})
  registerSkill(skillId,{use(ctx){
    const at=ctx.nowMs+tuning.trapArmMs
    placeZone(ctx.step,{skillId,level:ctx.level,ownerId:ctx.caster.id,side:ctx.enc.players.includes(ctx.caster)?'monsters':'party',covers:'all',targetId:ctx.target?.id ?? null,row:null,
      endsAtMs:Math.max(at,ctx.nowMs+(skillLevel(ctx.skill.duration1,ctx.level) ?? 0)),tickMs:tuning.trapArmMs,nextTickAtMs:at,hitsLeft:1})
  }})
}

export function supportSkill(skillId:number,options:{status:string;canTarget?(ctx:SkillContext,target:Combatant):boolean;ratePer10000?(level:number,ctx:SkillContext):number}):void {
  registerSkill(skillId,{use(ctx){
    if(ctx.target===null || options.canTarget?.(ctx,ctx.target)===false) return
    applyStatus(ctx.step,ctx.target,options.status,{source:ctx.caster,level:ctx.level,durationMs:skillLevel(ctx.skill.duration1,ctx.level) ?? 0,ratePer10000:options.ratePer10000?.(ctx.level,ctx) ?? 10000})
  }})
}

export function songSkill(skillId:number,options:{side:'party'|'monsters';status:string;vals(level:number,ctx:SkillContext):number[]}):void {
  const affect=(ctx:ZoneContext,target:Combatant)=>{
    if(target.id===ctx.caster.id) return
    const duration=Math.max(0,ctx.zone.endsAtMs-ctx.nowMs)+tuning.songLingerMs
    const old=Object.entries(target.statuses).find(([name])=>name.toLowerCase()===options.status.toLowerCase())?.[1]
    // One status per song: identical songs never add their values together.
    if(old!==undefined && old.level>ctx.level && old.endsAtMs>=ctx.nowMs+duration) return
    startStatus(ctx.step,target,options.status,{level:ctx.level,endsAtMs:ctx.nowMs+duration,sourceId:ctx.caster.id,vals:options.vals(ctx.level,ctx)})
  }
  registerZone(skillId,{onEnter:affect,end(ctx){
    for(const target of [...ctx.enc.players,...ctx.enc.monsters]){
      const entry=Object.entries(target.statuses).find(([name,status])=>name.toLowerCase()===options.status.toLowerCase()&&status.sourceId===ctx.caster.id)
      if(entry!==undefined) startStatus(ctx.step,target,entry[0],{...entry[1],endsAtMs:ctx.nowMs+tuning.songLingerMs})
    }
  }})
  registerSkill(skillId,{use(ctx){
    if(!startPerformance(ctx.step,ctx.caster,skillId,ctx.level)) return
    const dancing=ctx.caster.statuses.Dancing!
    const side=options.side==='party'?(ctx.enc.players.includes(ctx.caster)?'party':'monsters'):(ctx.enc.players.includes(ctx.caster)?'monsters':'party')
    placeZone(ctx.step,{skillId,level:dancing.level,ownerId:ctx.caster.id,side,covers:'all',targetId:null,row:null,endsAtMs:dancing.endsAtMs,tickMs:null,nextTickAtMs:null,hitsLeft:null})
  }})
}

/** battle.cpp:6290-6690, BF_MISC. Formula comes from the caller; DEF/MDEF never enter this path. */
export function miscDamage(ctx:SkillContext,target:Combatant,amount:number,options:{element?:Element;ignoreFlee?:boolean}={}):number {
  const damage=miscAmount(ctx,target,amount,options)
  return reportSkillDamage(ctx,target,damage>0,damage,'misc')
}

/** What `miscDamage` deals, without dealing it (Soul Breaker adds it to its weapon part, battle.cpp:5257-5261). */
export function miscAmount(ctx:SkillContext,target:Combatant,amount:number,options:{element?:Element;ignoreFlee?:boolean;ignoreElement?:boolean}={}):number {
  const flags=ctx.skill.damageFlags,range:'ranged'|'melee'=skillIsRanged(ctx)?'ranged':'melee'
  const kind={type:'misc' as const,range,skill:true}
  const listed=skillLevel(ctx.skill.element,ctx.level)
  const element=options.element ?? (listed==='Weapon'||listed==='Endowed'||listed==='Random'||listed===undefined?ctx.caster.weapon.element:listed)
  const ignoreElement=options.ignoreElement===true||flags.includes('IgnoreElement')
  let damage=Math.max(0,Math.trunc(amount))
  if(!options.ignoreFlee&&!flags.includes('IgnoreFlee') && !cannotDodge(target) && ctx.rng.int(0,99)>=Math.max(5,Math.min(100,80+ctx.caster.hit-fleeUnderAttack(target)))) damage=0
  if(target.kind==='player'&&!flags.includes('IgnoreDefCard')){
    let rate=1000
    const reduce=(value:number)=>{rate=Math.trunc(rate*(100-value)/100)}
    if(!ignoreElement) reduce(modifierFor(target.bonuses,'damageReductionFromElement',element,kind))
    reduce(modifierFor(target.bonuses,'damageReductionFromRace',ctx.caster.race,kind))
    reduce(modifierFor(target.bonuses,'damageReductionFromSize',ctx.caster.size))
    reduce(raceGroups(ctx.caster,ctx.data).reduce((sum,group)=>sum+modifierExactly(target.bonuses,'damageReductionFromRaceGroup',group),0))
    reduce(modifierFor(target.bonuses,'damageReductionFromClass',ctx.caster.monsterClass))
    reduce(bonusValue(target.bonuses,'miscDamageReduction'))
    if(range==='melee'||!flags.includes('IgnoreLongCard')) reduce(bonusValue(target.bonuses,range==='melee'?'meleeDamageReduction':'rangedDamageReduction'))
    damage-=Math.trunc(damage*(1000-rate)/1000)
  }
  if(ctx.caster.kind==='player') damage+=Math.trunc(damage*modifierExactly(ctx.caster.bonuses,'skillDamagePercent',ctx.skill.id)/100)
  if(target.kind==='player') damage-=Math.trunc(damage*modifierExactly(target.bonuses,'damageReductionFromSkill',ctx.skill.id)/100)
  if(!ignoreElement) damage=elementFix(damage,element,target,ctx.data,ctx.caster)
  const mob=target.mobId===null?undefined:ctx.data.mob(target.mobId)
  if(mob?.immunities.misc===true && damage>0) damage=1
  const hits=skillLevel(ctx.skill.hitCount,ctx.level) ?? 1
  damage=hits<0?Math.trunc(damage/-hits)*-hits:damage*hits
  if(mob!==undefined && mob.damageTaken!==100 && damage>0) damage=Math.max(1,Math.trunc(damage*mob.damageTaken/100))
  return Math.max(0,damage)
}
