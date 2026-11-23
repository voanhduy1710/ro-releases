import type {Stat} from '@ro-idle/game-data'
import {registerStatus,statusEntry} from '../registry.ts'
import {endStatuses} from '../../fight/status-changes.ts'
import type {StatusContext} from '../registry.ts'

// Clown and Gypsy statuses (pre-Renewal), plus the rate statuses Tarot Card of Fate starts that no other job had.

export const MARIONETTE_STATS:readonly Stat[]=['str','agi','vit','int','dex','luk']

/** Ends the partner's half of a Marionette pair: the fighter named by `sourceId`, if its half points back here. */
function endPartner(ctx:StatusContext,other:string):void {
  const partner=[...ctx.step.enc.players,...ctx.step.enc.monsters].find(f=>f.id===ctx.status.sourceId)
  const entry=partner===undefined?undefined:statusEntry(partner.statuses,other)
  if(partner!==undefined&&entry!==undefined&&entry[1].sourceId===ctx.self.id) endStatuses(ctx.step,partner,[entry[0]])
}

// ref: status.cpp:11377-11389 (vals = half the caster's own stat points, without job or gear bonuses),
// 6783-7134 (each stat lowered by it), 3176-3177 (MaxHP - 1000), 13700-13711 (the pair ends together).
registerStatus('Marionette',{
  stats(status,stats){MARIONETTE_STATS.forEach((key,i)=>{stats[key]-=status.vals?.[i] ?? 0})},
  bonuses:()=>[{kind:'maxHp',value:-1000}],
  end(ctx){endPartner(ctx,'Marionette2')}
})
// ref: status.cpp:11391-11414 (the caster's halves, each capped so the target's stat reaches at most
// max_parameter 99, worked out when it starts), 6783-7134.
registerStatus('Marionette2',{
  stats(status,stats){MARIONETTE_STATS.forEach((key,i)=>{stats[key]+=status.vals?.[i] ?? 0})},
  end(ctx){endPartner(ctx,'Marionette')}
})
// ref: status.cpp:11076-11077 (val2 = 500 - 100 x level), 8488-8489 (ASPD rate + val2). Its use while dancing
// is in fight/targeting.ts, skills/pipeline.ts and skills/performance.ts (upkeep x 3).
registerStatus('Longing',{aspdRate:status=>({add:status.vals?.[0] ?? 0})})
// ref: status.cpp:4939-4940 (players: MATK rate + val1); monsters have no MATK rate before Renewal.
registerStatus('Incmatkrate',{bonuses:status=>[{kind:'matkPercent',percent:status.level}]})
// ref: status.cpp:7565-7566.
registerStatus('Inchitrate',{modify(status,self){self.hit+=Math.trunc(self.hit*status.level/100)}})
