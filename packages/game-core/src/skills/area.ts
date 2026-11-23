import type { Combatant, Encounter } from '../state/types.ts'
import { tuning } from '../tuning.ts'

export type Row='front'|'back'

/** Same reach split as stage 4's isFrontLine; its module is owned by the parallel branch. */
export function rowOf(fighter:Combatant):Row {
  return Math.min(fighter.engageRangeCells ?? fighter.attackRangeCells,tuning.engageMaxCells)<=tuning.frontLineMaxCells?'front':'back'
}

export function alliesInArea(enc:Encounter,target:Combatant,radius:number):Combatant[] {
  const side=enc.players.includes(target)?enc.players:enc.monsters
  return side.filter(f=>f.hp>0 && (radius>=tuning.allyPartyRadius || (radius>=tuning.allyRowRadius?rowOf(f)===rowOf(target):f===target)))
}
