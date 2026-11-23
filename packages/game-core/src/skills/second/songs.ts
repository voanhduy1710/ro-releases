import type {Combatant} from '../../state/types.ts'
import {registerSkill,type SkillContext} from '../registry.ts'
import {placeZone,registerZone,type ZoneContext} from '../zones.ts'
import {startPerformance} from '../performance.ts'
import {startStatus,endStatuses} from '../../fight/status-changes.ts'
import {statusEntry} from '../../statuses/registry.ts'
import {hasStatus} from '../../statuses/engine.ts'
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
    // status_change_start: the database's fail list stops it, its end-on-start list is cleared first.
    if(definition?.fail.some(other=>hasStatus(target,other))) return
    const old=statusEntry(target.statuses,name)?.[1]
    // One status per song; a stronger copy of the same song is kept (skill.cpp:6555, `if (!sce)`).
    if(old!==undefined && old.sourceId!==ctx.caster.id && old.level>ctx.level) return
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

function startSong(ctx:SkillContext,skillId:number,options:SongOptions):void {
  if(!startPerformance(ctx.step,ctx.caster,skillId,ctx.level)) return
  const dancing=statusEntry(ctx.caster.statuses,'Dancing')?.[1]
  if(dancing===undefined) return
  const onPlayers=ctx.enc.players.includes(ctx.caster)
  const side=(options.side==='party')===onPlayers?'party':'monsters'
  const interval=options.tick===undefined?null:(ctx.skill.unit?.intervalMs ?? 0)>0?ctx.skill.unit!.intervalMs:null
  placeZone(ctx.step,{skillId,level:dancing.level,ownerId:ctx.caster.id,side,covers:'all',targetId:null,row:null,endsAtMs:dancing.endsAtMs,
    tickMs:interval,nextTickAtMs:interval===null?null:ctx.nowMs+interval,hitsLeft:null})
}
