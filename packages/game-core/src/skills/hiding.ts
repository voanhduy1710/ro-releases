import type { GameData } from '../data/game-data.ts'
import type { Combatant, Encounter } from '../state/types.ts'
import type { FightStep } from '../fight/world.ts'
import { endStatuses } from '../fight/status-changes.ts'
import { statusEntry } from '../statuses/registry.ts'

const HIDDEN=new Set(['hiding','cloaking','chasewalk'])
export function isHidden(fighter:Combatant):boolean {return [...HIDDEN].some(name=>statusEntry(fighter.statuses,name)!==undefined)}

/** Reference status.cpp:2241: detector mode alone bypasses hiding; area hits can reveal it. */
export function canBeTargeted(_enc:Encounter,attacker:Combatant,target:Combatant,area:boolean,data?:GameData):boolean {
  // unit.cpp:3394-3395 (unit_can_attack, direct attacks only): a charmed non-player does not attack the one who
  // charmed it (DC_WINKCHARM); area hits are not checked.
  if(!area && attacker.kind!=='player' && statusEntry(attacker.statuses,'Winkcharm')?.[1].sourceId===target.id) return false
  return canBeSeen(attacker,target,area,data)
}

/** Hiding alone, without Wink of Charm: unit_can_attack (unit.cpp:2932, 3227) guards attacks, not skills. */
export function canBeSeen(attacker:Combatant,target:Combatant,area:boolean,data?:GameData):boolean {
  return target.hp>0 &&(area || !isHidden(target) || (attacker.mobId!==null && data?.mob(attacker.mobId)?.detector===true))
}

export function reveal(step:FightStep,target:Combatant):void {
  endStatuses(step,target,Object.keys(target.statuses).filter(name=>HIDDEN.has(name.toLowerCase())))
}
