import type {Combatant} from '../../state/types.ts'
import {registerSkill,type SkillContext} from '../registry.ts'
import {placeZone,registerZone,removeZone,type ZoneContext} from '../zones.ts'
import {startPerformance} from '../performance.ts'
import {firstUnitPassAt} from '../generic.ts'
import {startStatus,endStatuses} from '../../fight/status-changes.ts'
import {statusEntry} from '../../statuses/registry.ts'
import {applyStatus,hasStatus} from '../../statuses/engine.ts'
import {tuning} from '../../tuning.ts'

/**
 * Songs, dances and ensembles of the Bard and Dancer lines, built on `performance.ts` (Dancing, partner, upkeep).
 * Like `generic.ts`'s songSkill, with what these jobs need on top: values worked out per target, zones that tick
 * (Dissonance, Ugly Dance, Lullaby, Apple of Idun's heal), and the reference's linger rule by unit kind.
 *
 * ref: skill.cpp:6544-6585 (onplace: performer excluded, first status kept), 7652-7663, 7700-7775 (onleft:
 * players keep a song for skill_get_time2(id,1) = 20 s, the plan's songLingerMs; non-players and ensemble
 * statuses end at once; Lullaby's sleep stays).
 */
export type SongOptions={
  side:'party'|'monsters'
  status?:string
  vals?(level:number,ctx:ZoneContext,target:Combatant):number[]
  /** Run on the unit's interval (`unit.intervalMs`). */
  tick?(ctx:ZoneContext):void
  /** Ensemble statuses end when the ensemble ends (skill.cpp:7700-7720). */
  ensemble?:boolean
}

/** The caster's level of a skill by id; 0 for monsters. */
export function learned(fighter:Combatant,skillId:number):number {return fighter.skills?.[skillId] ?? 0}

/** Fighters a song zone of this context covers, other than the performer (skill.cpp:6557-6562). */
export function songTargets(ctx:ZoneContext):Combatant[] {
  const casterSide=ctx.enc.players.includes(ctx.caster)?ctx.enc.players:ctx.enc.monsters
  const otherSide=casterSide===ctx.enc.players?ctx.enc.monsters:ctx.enc.players
  const side=ctx.zone.side==='both'?[...casterSide,...otherSide]:(ctx.zone.side==='party')===(casterSide===ctx.enc.players)?casterSide:otherSide
  return side.filter(f=>f.hp>0&&f.id!==ctx.caster.id)
}

function lingers(options:SongOptions,target:Combatant):boolean {return options.ensemble!==true&&target.kind==='player'}

export function performSong(skillId:number,options:SongOptions):void {
  const name=options.status
  const affect=(ctx:ZoneContext,target:Combatant)=>{
    if(name===undefined||target.id===ctx.caster.id||target.hp<=0) return
    const definition=ctx.data.status(name)
    // status_change_start (statuses/engine.ts applyStatus): boss and MVP resistance from the database flags, then
    // the fail list stops it and its end-on-start list is cleared first.
    const mob=target.kind==='monster'&&target.mobId!==null?ctx.data.mob(target.mobId):undefined
    if(mob?.immunities.statusEffects===true&&definition?.flags.includes('BossResist')) return
    if(mob?.isMvp===true&&definition?.flags.includes('MvpResist')) return
    if(definition?.fail.some(other=>hasStatus(target,other))) return
    const old=statusEntry(target.statuses,name)?.[1]
    // One status per song: whatever copy is already there is kept (skill.cpp:6555, 6573 `if (!sce)`), whoever
    // played it and at whatever level; only the same performer's own copy is renewed by its new zone.
    if(old!==undefined && old.sourceId!==ctx.caster.id) return
    if(definition!==undefined) endStatuses(ctx.step,target,definition.endOnStart)
    const endsAtMs=ctx.zone.endsAtMs+(lingers(options,target)?tuning.songLingerMs:0)
    startStatus(ctx.step,target,statusEntry(target.statuses,name)?.[0] ?? name,{level:ctx.level,endsAtMs,sourceId:ctx.caster.id,vals:options.vals?.(ctx.level,ctx,target) ?? []})
  }
  registerZone(skillId,{onEnter:affect,
    ...(options.tick===undefined?{}:{tick:options.tick}),
    end(ctx){
      if(name===undefined) return
      for(const target of [...ctx.enc.players,...ctx.enc.monsters]){
        const entry=statusEntry(target.statuses,name)
        if(entry===undefined||entry[1].sourceId!==ctx.caster.id) continue
        if(lingers(options,target)) startStatus(ctx.step,target,entry[0],{...entry[1],endsAtMs:Math.min(entry[1].endsAtMs,ctx.nowMs+tuning.songLingerMs)})
        else endStatuses(ctx.step,target,[entry[0]])
      }
    }})
  registerSkill(skillId,{use(ctx){startSong(ctx,skillId,options)}})
}

/**
 * Frost Joker and Scream. ref: archer/unbarringoctave.cpp:10-20,22-26; archer/dazzler.cpp:10-21,23-27;
 * skill.cpp:3738-3742,10871-10898. Three seconds after the cast every living fighter but the caster is tried:
 * enemies at (150 + 50 x level + extra)/1000 for duration2, the caster's own side at a quarter of that rate for
 * duration1. Area = everyone in the fight (plan rule; the reference uses the caster's screen).
 */
export function jokeSkill(skillId:number,status:string,extra:number):void {
  registerZone(skillId,{tick(ctx){
    if(ctx.caster.hp>0){
      const base=150+50*ctx.level+extra,allies=ctx.enc.players.includes(ctx.caster)?ctx.enc.players:ctx.enc.monsters
      for(const target of [...ctx.enc.players,...ctx.enc.monsters]){
        if(target===ctx.caster||target.hp<=0) continue
        const party=allies.includes(target)
        applyStatus(ctx.step,target,status,{source:ctx.caster,level:ctx.level,ratePer10000:(party?Math.trunc(base/4):base)*10,
          durationMs:(party?ctx.skill.duration1:ctx.skill.duration2)[ctx.level-1] ?? 0})
      }
    }
    removeZone(ctx.step,ctx.zone.id,'used')
  }})
  registerSkill(skillId,{use(ctx){placeZone(ctx.step,{skillId,level:ctx.level,ownerId:ctx.caster.id,side:'both',covers:'all',targetId:null,row:null,
    endsAtMs:ctx.nowMs+3000,tickMs:null,nextTickAtMs:ctx.nowMs+3000,hitsLeft:1})}})
}

function startSong(ctx:SkillContext,skillId:number,options:SongOptions):void {
  if(!startPerformance(ctx.step,ctx.caster,skillId,ctx.level)) return
  const dancing=statusEntry(ctx.caster.statuses,'Dancing')?.[1]
  if(dancing===undefined) return
  // skill.cpp:6191-6194, 8047-8048: both performers remember the dance at the level performed, for Encore.
  ctx.caster.lastDance={skillId,level:dancing.level}
  const partner=dancing.sourceId===ctx.caster.id?undefined:ctx.enc.players.concat(ctx.enc.monsters).find(f=>f.id===dancing.sourceId)
  if(partner!==undefined) partner.lastDance={skillId,level:dancing.level}
  const onPlayers=ctx.enc.players.includes(ctx.caster)
  const side=(options.side==='party')===onPlayers?'party':'monsters'
  const interval=options.tick===undefined?null:(ctx.skill.unit?.intervalMs ?? 0)>0?ctx.skill.unit!.intervalMs:null
  placeZone(ctx.step,{skillId,level:dancing.level,ownerId:ctx.caster.id,side,covers:'all',targetId:null,row:null,endsAtMs:dancing.endsAtMs,
    tickMs:interval,nextTickAtMs:interval===null?null:firstUnitPassAt(ctx.nowMs,dancing.endsAtMs-ctx.nowMs),hitsLeft:null})
}
