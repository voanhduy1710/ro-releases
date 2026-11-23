import {registerStatus} from '../registry.ts'
import type {Element} from '@ro-idle/game-data'

// Pre-Renewal ensemble statuses: skill_unitsetting values (skill.cpp:5966-5979) arrive as status val2/val3
// (skill.cpp:6544-6556), here vals[0]/vals[1]. The status.cpp:11083-11096 values are Renewal only.

// ref: mob.cpp:3086-3088. Killed while under the ensemble: its exp is raised (engine/advance.ts reads it).
registerStatus('Richmankim',{end({self,status},reason){if(reason==='death')self.expBonusPercent=status.vals?.[0] ?? 0}})
// ref: status.cpp:7868-7869 (soft DEF is 0, both branches).
registerStatus('Eternalchaos',{modify(_status,self){self.def2=0}})
// ref: status.cpp:7345-7346 (weapon attack, non-RENEWAL), 7774-7775 (hard DEF).
registerStatus('Drumbattle',{modify(status,self){
  const atk=status.vals?.[0] ?? 0
  if(self.kind==='player'){self.weapon={...self.weapon,atk:self.weapon.atk+atk};if(self.leftWeapon!==null)self.leftWeapon={...self.leftWeapon,atk:self.leftWeapon.atk+atk}}
  else {self.atkMin+=atk;self.atkMax+=atk}
  self.def+=status.vals?.[1] ?? 0
}})
// ref: status.cpp:7359-7369 (non-RENEWAL): a player gains it only with a level 4 weapon in hand.
registerStatus('Nibelungen',{modify(status,self){
  const atk=status.vals?.[0] ?? 0
  if(self.kind!=='player'){self.atkMin+=atk;self.atkMax+=atk}
  else if(self.weapon.level===4) self.weapon={...self.weapon,atk:self.weapon.atk+atk}
}})
// ref: status.cpp:2192-2201 (pre-renewal): no skill while it lasts; read by skills/monster-ai.ts blockedFromCasting.
registerStatus('Rokisweil',{})
// ref: skill.cpp:9936-9949; skills/pipeline.ts itemNeed waives gemstones under it.
registerStatus('Intoabyss',{})
// ref: status.cpp:4803-4818 (non-RENEWAL list: every element but Neutral); status resistance in statuses/resistance.ts.
const SIEGFRIED:Element[]=['Water','Earth','Fire','Wind','Poison','Holy','Dark','Ghost','Undead']
registerStatus('Siegfried',{bonuses:status=>SIEGFRIED.map(element=>({kind:'damageReductionFromElement' as const,element,percent:status.vals?.[0] ?? 0}))})
