import {registerStatus} from '../registry.ts'
import {reveal} from '../../skills/hiding.ts'
import {distanceCells} from '../../fight/approach.ts'
import {endStatuses} from '../../fight/status-changes.ts'

// ref: status.cpp:11285-11291,14202-14219,15203 onward. Sight checks its three-cell area every 20 ms.
registerStatus('Sight',{tickMs:20,tick({step,self}){
  const enemies=step.enc.players.includes(self)?step.enc.monsters:step.enc.players
  const radius=step.data.skill(10)?.splashArea[0] ?? 3
  for(const target of enemies)if(target.hp>0&&distanceCells(step.enc,target,step.atMs,step.data)<=radius)reveal(step,target)
}})
// ref: battle.cpp:1879-1894; even an unaffordable final hit receives its current tier's reduction.
registerStatus('EnergyCoat',{priority:12,onDamageTaken({step,self,name},hit){
  if(hit.kind!=='weapon'||hit.skillId===485)return hit
  const tier=Math.trunc((Math.trunc(100*self.sp/Math.max(1,self.maxSp))-1)/20),cost=Math.trunc((10+5*tier)*self.maxSp/1000)
  if(self.sp<cost)endStatuses(step,self,[name]);else self.sp-=cost
  return {...hit,amount:hit.amount-Math.trunc(hit.amount*6*(1+tier)/100)}
}})
