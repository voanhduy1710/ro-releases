import {registerStatus} from '../registry.ts'
import {distanceCells} from '../../fight/approach.ts'

// ref: db/pre-re status.yml Ankle (NoMove); skill.cpp:6995-7035. No map: a melee monster still walking up is held
// in place for the whole snare, so its arrival (its next action) moves back by that time. One already in reach
// keeps attacking, as a snared monster beside its target does in RO; ranged and players are not delayed.
registerStatus('Ankle',{started({step,self,status}){
  const mob=self.mobId===null?undefined:step.data.mob(self.mobId),next=step.enc.next[self.id]
  if(mob===undefined||next===undefined||!mob.behavior.canMove||self.attackRangeCells>3) return
  if(distanceCells(step.enc,self,step.atMs,step.data)<=self.attackRangeCells) return
  step.enc.next[self.id]=Math.max(next,step.atMs)+(status.endsAtMs-step.atMs)
}})
