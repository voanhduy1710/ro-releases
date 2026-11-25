import {registerStatus} from '../registry.ts'
import {endStatuses} from '../../fight/status-changes.ts'
import {MERC_SUFFIX} from '../../companions/ids.ts'
import '../jobs/paladin.ts'

/**
 * Priest statuses. Aspersio and Benedictio are registered with Gospel (statuses/jobs/paladin.ts); Slow Poison is
 * read by the poison tick (statuses/ailments.ts, status.cpp:14244); Suffragium by the cast time
 * (skills/pipeline.ts castMsOf, skill.cpp:10224-10228); Magnificat by the rest rule (rules/rest.ts).
 */

// ref: status.cpp:11623-11624 (val2 = 5 x level), 7348-7349: weapon attack of both hands; a monster's attack.
registerStatus('Impositio',{modify(status,self){
  const atk=5*status.level
  if(self.kind==='player'){self.weapon={...self.weapon,atk:self.weapon.atk+atk};if(self.leftWeapon!==null)self.leftWeapon={...self.leftWeapon,atk:self.leftWeapon.atk+atk}}
  else {self.atkMin+=atk;self.atkMax+=atk}
}})
// ref: status.cpp:11787-11792, non-RENEWAL val2 = 15 x level; consumed at cast start by skills/pipeline.ts.
registerStatus('Suffragium',{start({status}){return [15*status.level]}})
// ref: status.cpp:14244 (the poison tick reads it).
registerStatus('SlowPoison',{})
// ref: status.cpp:5439-5440 (+100% SP regeneration); rules/rest.ts turns it into the rest rate (plan rest rule).
registerStatus('Magnificat',{})
// ref: status.cpp:7129-7130.
registerStatus('Gloria',{stats(_status,stats){stats.luk+=30}})

const THROW_STONE=152,HOLY_LIGHT=156,PRESSURE=367
// ref: status.cpp:10914-10920 (val2 = max HP x (12 + 2 x (level - 1))%, val3 = level / 2 + 5 hits); battle.cpp:
// 1291-1303: every hit wears the barrier down, a weapon hit (or Throw Stone) only lets the overflow through; it ends
// on its last hit, an empty barrier, Holy Light or Pressure. First of the blocking statuses (after Lex Aeterna and
// Assumptio, which change the damage earlier in battle_calc_damage).
registerStatus('Kyrie',{
  priority:-6,
  beforeCellProtection:true,
  start({self,status}){return [Math.trunc(self.maxHp*(status.level*2+10)/100),Math.trunc(status.level/2)+5]},
  onDamageTaken({step,self,name,status},hit){
    if(hit.amount<=0)return hit
    const barrier=(status.vals?.[0] ?? 0)-hit.amount,hits=(status.vals?.[1] ?? 0)-1
    const amount=hit.kind==='weapon'||hit.skillId===THROW_STONE?(barrier>=0?0:-barrier):hit.amount
    if(hits<=0||barrier<=0||hit.skillId===HOLY_LIGHT||hit.skillId===PRESSURE)endStatuses(step,self,[name])
    else self.statuses={...self.statuses,[name]:{...status,vals:[barrier,hits]}}
    return {...hit,amount}
  }
})
// ref: battle.cpp:1743-1750: the next damage of any kind is doubled, then the status ends. status.cpp:10816-10832
// gives it no time limit; Freeze and Stone keep it off (status.yml Fail, status.cpp:2224). A mercenary's skill ends it
// without the doubling: only a mercenary's normal attacks are doubled (battle.cpp:1744-1745, stage 6 Task 6).
registerStatus('Aeterna',{
  priority:-40,
  beforeCellProtection:true,
  onDamageTaken({step,self,name},hit){
    if(hit.amount<=0)return hit
    endStatuses(step,self,[name])
    if(hit.skillId!==null&&hit.sourceId.endsWith(MERC_SUFFIX))return hit
    return {...hit,amount:hit.amount*2}
  }
})
