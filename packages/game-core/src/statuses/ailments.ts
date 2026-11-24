import { startStatus } from '../fight/status-changes.ts'
import { registerStatus } from './registry.ts'
import type { StatusContext, StatusHandler } from './registry.ts'

/** Status damage is passive: it neither supplies weapon-damage credit nor interrupts casts. */
function loseHp(ctx: StatusContext, amount: number): void {
  const taken=Math.min(Math.max(amount,0),ctx.self.hp)
  if (taken === 0) return
  ctx.self.hp-=taken
  ctx.step.events?.push({kind:'statusTick',atMs:ctx.step.atMs,partyId:ctx.step.partyId,id:ctx.self.id,status:ctx.name,damage:taken,hp:ctx.self.hp})
}

// ref: status.cpp:7569,7681; subtract the truncated reduction, rather than truncate the final 75%.
registerStatus('Blind',{modify(_status,fighter){
  fighter.hit=Math.max(fighter.hit-Math.trunc(fighter.hit*25/100),1)
  fighter.flee=Math.max(fighter.flee-Math.trunc(fighter.flee*25/100),1)
}})

// ref: status.cpp:7123; battle.cpp:4361. Player LUK is changed before derived stats are built.
registerStatus('Curse',{
  priority:100,
  stats(_status,stats){stats.luk=0},
  fighter(_status,fighter){fighter.stats={...fighter.stats,luk:0}},
  attackPercent:()=>-25
})

function petrified(element:'Water'|'Earth'): StatusHandler {
  return {modify(_status,fighter){
    // ref: status.cpp:7792-7795,7950-7953,8774-8777,8808-8811.
    fighter.def=Math.trunc(fighter.def/2)
    fighter.mdef+=Math.trunc(25*fighter.mdef/100)
    fighter.element=element;fighter.elementLevel=1
  }}
}
registerStatus('Freeze',petrified('Water'))
registerStatus('Stone',{
  ...petrified('Earth'),tickMs:5000,
  // ref: status.cpp:14237-14239; status_percent_change:1921-1927 (at least one, nonlethal).
  tick(ctx){if(ctx.self.hp>Math.trunc(ctx.self.maxHp/4)) loseHp(ctx,Math.min(Math.max(Math.trunc(ctx.self.maxHp/100),1),ctx.self.hp-1))}
})
registerStatus('StoneWait',{
  end(ctx,reason){
    if(reason!=='expired'||ctx.self.hp<=0) return
    const duration=ctx.status.vals?.[0] ?? 0
    if(duration<=0) return
    // The wait already passed resistance; transition after removing it (no overlapping OPT1 state).
    startStatus(ctx.step,ctx.self,'Stone',{
      level:ctx.status.level,endsAtMs:ctx.step.atMs+duration,
      sourceId:ctx.status.sourceId ?? null,vals:[],nextTickAtMs:ctx.step.atMs+5000
    })
  }
})

function poison(deadly:boolean):StatusHandler {
  return {
    // ref: status.cpp:7796,7887; poison lowers hard DEF for non-players, soft DEF for all.
    modify(_status,fighter){
      if(fighter.kind!=='player') fighter.def=Math.trunc(fighter.def*75/100)
      fighter.def2=Math.max(Math.trunc(fighter.def2*75/100),1)
    },
    ...(deadly ? {start(ctx:StatusContext){
      // ref: status.cpp:11151-11159: an initial 10% for players, 15% for others, never below one quarter.
      const quarter=Math.trunc(ctx.self.maxHp/4)
      loseHp(ctx,Math.min(Math.trunc(ctx.self.maxHp*(ctx.self.kind==='player'?10:15)/100),Math.max(ctx.self.hp-quarter,0)))
      return [...(ctx.status.vals ?? [])]
    }} : {}),
    tickMs:1000,
    tick(ctx){
      // ref: status.cpp:14242-14251; the threshold is tested before damage, not a clamp after it.
      if(ctx.self.statuses.SlowPoison!==undefined) return
      const amount=2+(ctx.self.kind==='player'
        ? (deadly?Math.trunc(ctx.self.maxHp/50):Math.trunc(ctx.self.maxHp*3/200))
        : Math.trunc(ctx.self.maxHp/(deadly?100:200)))
      if(ctx.self.hp>Math.max(Math.trunc(ctx.self.maxHp/4),amount)) loseHp(ctx,amount)
    }
  }
}
registerStatus('Poison',poison(false))
registerStatus('Dpoison',poison(true))
registerStatus('Bleeding',{
  tickMs:10000,
  // ref: status.cpp:14255-14263: 200..799, lethal only to a player.
  tick(ctx){
    let amount=ctx.step.rng.int(200,799)
    if(ctx.self.kind!=='player') amount=Math.min(amount,ctx.self.hp-1)
    loseHp(ctx,amount)
  }
})
// States/ending-on-damage are supplied by status.yml. Confusion's map walking has no abstract-fight analogue.
for(const name of ['Stun','Sleep','Silence','Confusion']) registerStatus(name,{})
