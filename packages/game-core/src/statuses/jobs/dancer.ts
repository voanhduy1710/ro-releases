import {registerStatus} from '../registry.ts'
import {distanceCells} from '../../fight/approach.ts'

// Pre-Renewal dance statuses carry the caster's skill_unitsetting values (skill.cpp:5913-5952) in `vals`, worked
// out by skills/second/dancer.ts; status val2/val3 there are vals[0]/vals[1] here.

// ref: status.cpp:7553-7554.
registerStatus('Humming',{modify(status,self){self.hit+=status.vals?.[0] ?? 0}})
// ref: status.cpp:8482-8483 (players only: ASPD rate + val2), 8084-8085 (walk slower by val3 percent). Without a
// map, walking matters only for a melee monster still approaching: the rest of its walk takes val3 percent longer.
registerStatus('Dontforgetme',{
  aspdRate:status=>({add:status.vals?.[0] ?? 0}),
  started({step,self,status}){
    const mob=self.mobId===null?undefined:step.data.mob(self.mobId),next=step.enc.next[self.id]
    if(mob===undefined||next===undefined||self.attackRangeCells>3) return
    const cells=Math.max(0,distanceCells(step.enc,self,step.atMs,step.data)-self.attackRangeCells)
    step.enc.next[self.id]=next+Math.trunc(cells*mob.walkSpeed*(status.vals?.[1] ?? 0)/100)
  }
})
// ref: status.cpp:7511-7512 (critical + val2, tenths). The crit damage part (4864) is Renewal only.
registerStatus('Fortune',{modify(status,self){self.critical+=status.vals?.[0] ?? 0}})
// ref: status.cpp:3373-3374 (max SP rate + val2), 4662-4663 (SP cost rate - val3).
registerStatus('Service4u',{
  poolPercent:(status,pool)=>pool==='sp'?status.vals?.[0] ?? 0:0,
  bonuses:status=>[{kind:'spCostPercent',percent:-(status.vals?.[1] ?? 0)}]
})
// ref: status.cpp:5677-5680, unit.cpp:3394-3395, status.cpp:1565-1571. A charmed monster will not attack the
// Dancer (skills/hiding.ts canBeTargeted) and keeps the charm until it takes damage. Its no-cast part waits for
// monster skills (stage 5 Task 12).
registerStatus('Winkcharm',{})
