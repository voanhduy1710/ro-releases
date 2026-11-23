import type {WeaponType} from '@ro-idle/game-data'
import type {Character,Combatant} from '../state/types.ts'
import {addBonus,type BonusSet,type ResolvedBonusEffect} from '../equipment/bonus-set.ts'
import {registerPassive as markPassive} from './registry.ts'

type PassiveHandler={modify?(self:Combatant,level:number):void;mastery?(level:number,self:Combatant,target:Combatant,weaponType:WeaponType):number;bonuses?(level:number,character:Character):ResolvedBonusEffect[]}
const handlers=new Map<number,PassiveHandler>()

/** Empty options are only for a passive already implemented in derive/combat/rest/shop rules. */
export function registerPassive(skillId:number,handler:PassiveHandler):void {handlers.set(skillId,handler);markPassive(skillId)}

export function addPassiveBonuses(set:BonusSet,character:Character):void {
  for(const [id,handler] of handlers){const level=character.skills[id] ?? 0;if(level>0)for(const bonus of handler.bonuses?.(level,character) ?? [])addBonus(set,'main',bonus)}
}

/** Once per fighter rebuild, before status modifiers; never once per blow. */
export function applyPassives(fighter:Combatant):void {
  if(fighter.kind!=='player'||fighter.skills===undefined) return
  for(const [id,handler] of handlers){const level=fighter.skills[id] ?? 0;if(level>0)handler.modify?.(fighter,level)}
}

/** Added where the pre-renewal damage pipeline already applies mastery (battle.cpp:2277-2347). */
export function passiveMastery(self:Combatant,target:Combatant,weaponType:WeaponType):number {
  if(self.kind!=='player'||self.skills===undefined) return 0
  let amount=0
  for(const [id,handler] of handlers){const level=self.skills[id] ?? 0;if(level>0)amount+=handler.mastery?.(level,self,target,weaponType) ?? 0}
  return amount
}
