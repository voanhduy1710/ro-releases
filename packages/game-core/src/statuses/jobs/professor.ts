import {registerStatus,statusEntry} from '../registry.ts'
import {endStatuses} from '../../fight/status-changes.ts'
import {placeZone,removeZone} from '../../skills/zones.ts'
import {distanceCells} from '../../fight/approach.ts'
import {castTriggeredSkill} from '../../skills/autocast.ts'

// ref: status.cpp:11700-11703,4941-4942,7997-7998; MATK rate joins item rates for players.
registerStatus('Mindbreaker',{
  bonuses:status=>[{kind:'matkPercent',percent:20*status.level}],
  fighter(status,self){self.matkMin+=Math.trunc(self.matkMin*20*status.level/100);self.matkMax+=Math.trunc(self.matkMax*20*status.level/100)},
  modify(status,self){self.mdef2-=Math.trunc(self.mdef2*12*status.level/100)}
})
registerStatus('Memorize',{start:()=>[5]}) // skill.cpp cast path consumes charges, including unaffected casts.
// ref: battle.cpp:1844-1849,3281-3282. Pressure/Gravitation already bypass final protections.
registerStatus('Fogwall',{onDamageTaken(_ctx,hit){return {...hit,amount:hit.skillId!==null?hit.amount-Math.trunc(hit.amount*25/100):hit.kind==='weapon'&&hit.ranged?Math.trunc(hit.amount/4):hit.amount}}})
// Spider Web units retain their independent expiry times. Fire consumes the one expiring first.
registerStatus('Spiderweb',{
  modify(_status,self){self.flee-=Math.trunc(self.flee*50/100)},
  started({step,self,status}){
    const oldUntil=status.vals?.[3] ?? step.atMs,wasBound=status.vals?.[4]===1
    if(wasBound||self.attackRangeCells<=3&&distanceCells(step.enc,self,step.atMs,step.data)>self.attackRangeCells){
      const next=step.enc.next[self.id];if(next!==undefined)step.enc.next[self.id]=next+Math.max(0,status.endsAtMs-Math.max(step.atMs,oldUntil))
      self.statuses={...self.statuses,Spiderweb:{...status,vals:[...(status.vals?.slice(0,4) ?? []),1]}}
    }
  },
  onBeforeHit({step,self,status},hit){
    if(hit.element!=='Fire'||hit.websConsumed===0)return
    const ids=status.vals?.slice(0,3) ?? []
    const zones=(step.enc.zones ?? []).filter(zone=>ids.includes(Number(zone.id.slice(1))))
    zones.sort((a,b)=>a.endsAtMs-b.endsAtMs)
    if(zones[0]!==undefined)for(const zone of zones.slice(0,hit.websConsumed ?? 1))removeZone(step,zone.id,'used');else endStatuses(step,self,['Spiderweb'])
  },
  end({step,self,status},reason){
    if(reason==='replaced')return
    if(status.vals?.[4]===1&&step.enc.next[self.id]!==undefined)step.enc.next[self.id]=Math.max(step.atMs,step.enc.next[self.id]!-Math.max(0,status.endsAtMs-step.atMs))
    for(const id of status.vals?.slice(0,3) ?? [])if(id>0)removeZone(step,`z${id}`,'removed')
  }
})
// ref: status.cpp:11799-11800; skill.cpp:3290-3297. The repeat is free and is marked against recursion.
registerStatus('Doublecast',{start:({status})=>[30+10*status.level],onSkillResolved({step,self,status},skill,target,level,repeated){
  if(repeated||![14,19,20].includes(skill.id)||step.rng.int(0,99)>=(status.vals?.[0] ?? 30+10*status.level))return
  if(self.attackMotionMs<=0){castTriggeredSkill(step,self,target,skill.id,level,true);return}
  const at=step.atMs+Math.max(1,self.attackMotionMs)
  placeZone(step,{skillId:482,level:status.level,ownerId:self.id,side:step.enc.players.includes(self)?'monsters':'party',covers:'one',targetId:target.id,row:null,endsAtMs:at,tickMs:null,nextTickAtMs:at,hitsLeft:null,vals:[skill.id,level]})
}})
