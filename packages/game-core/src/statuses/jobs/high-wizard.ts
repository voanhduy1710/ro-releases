import {registerStatus} from '../registry.ts'
import {endStatuses,refit} from '../../fight/status-changes.ts'
import {removeZone} from '../../skills/zones.ts'

// ref: status.cpp:10923-10928,6269-6271; skill.cpp:13620-13640; unit.cpp:2482,2754.
registerStatus('Magicpower',{
  start({status}){return [1,5*status.level,0]},
  modify(status,self){if(status.vals?.[2]===1){const rate=status.vals[1] ?? 5*status.level;self.matkMin+=Math.trunc(self.matkMin*rate/100);self.matkMax+=Math.trunc(self.matkMax*rate/100)}},
  onCastStart({step,self,name,status},skill){
    if(skill.type!=='Magic'||skill.damageFlags.includes('NoDamage'))return
    if(status.vals?.[2]===1)endStatuses(step,self,[name])
    else {self.statuses={...self.statuses,[name]:{...status,vals:[1,5*status.level,1]}};refit(step,self)}
  }
})
// vals: [ASPD reduction, channel owner=1/enemy=0, numeric zone id]. Ref: status.cpp:11446-11448,8498-8499.
registerStatus('Gravitation',{
  blocks:(status,state)=>status.vals?.[1]===1&&(state==='NoMove'||state==='NoConsumeItem'),
  start({status}){return [50*status.level,status.vals?.[1] ?? 0,status.vals?.[2] ?? 0]},
  aspdRate(status){return {add:status.vals?.[1]===1?0:50*status.level}},
  fighter(status,self){if(status.vals?.[1]!==1){const rate=1000+50*status.level;self.attackMotionMs=Math.trunc(self.attackMotionMs*rate/1000);self.attackDelayMs=Math.trunc(self.attackDelayMs*rate/1000)}},
  onHpTaken({step,self,status,name}){if(status.vals?.[1]===1)endStatuses(step,self,[name])},
  end({step,status}){if(status.vals?.[1]===1)removeZone(step,`z${status.vals[2]}`,'removed')}
})
