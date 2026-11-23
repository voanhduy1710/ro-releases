import {registerStatus,statusEntry} from '../registry.ts'
import {applyStatus} from '../engine.ts'
import {endStatuses} from '../../fight/status-changes.ts'

// ref: status.cpp:10873-10875,14222-14235,13560-13563. The check remains exactly every 100 ms.
registerStatus('AutoBerserk',{
  tickMs:100,
  tick({step,self}){
    const provoke=statusEntry(self.statuses,'Provoke')?.[1]
    if(provoke?.vals?.[2]===1){if(self.hp>Math.trunc(self.maxHp/4))endStatuses(step,self,['Provoke'])}
    else if(self.hp<=Math.trunc(self.maxHp/4))applyStatus(step,self,'Provoke',{source:self,level:10,durationMs:Number.MAX_SAFE_INTEGER-step.atMs,ratePer10000:10000,noRateDef:true,noTickDef:true,vals:[0,0,1]})
  },
  end({step,self}){if(statusEntry(self.statuses,'Provoke')?.[1].vals?.[2]===1)endStatuses(step,self,['Provoke'])}
})
