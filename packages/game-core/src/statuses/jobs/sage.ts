import {registerStatus,statusEntry} from '../registry.ts'
import {skillLevel} from '../../skills/level.ts'
import {castTriggeredSkill} from '../../skills/autocast.ts'
import {afterCastDelayMs} from '../../skills/pipeline.ts'
import type {Element} from '@ro-idle/game-data'
import {skillDisabled} from '../../skills/failure.ts'

// ref: endowblaze/tsunami/tornado/quake; status.cpp weapon element calculation.
for(const [name,element] of [['Fireweapon','Fire'],['Waterweapon','Water'],['Windweapon','Wind'],['Earthweapon','Earth']] as const)
  registerStatus(name,{modify(_status,self){self.weapon={...self.weapon,element};if(self.leftWeapon!==null)self.leftWeapon={...self.leftWeapon,element}}})
registerStatus('Elementalchange',{modify(status,self){self.element=elements[status.vals?.[0] ?? 0] ?? 'Neutral';self.elementLevel=Math.min(4,status.level)}})
const elements:readonly Element[]=['Neutral','Water','Earth','Fire','Wind','Poison','Holy','Dark','Ghost','Undead']

// ref: status.cpp:10994-11038; secondary stats require matching armor, element damage does not.
const enchant=[10,14,17,19,20],hp=[5,9,12,14,15]
registerStatus('Volcano',{
  start({self,status}){return [self.element==='Fire'?status.level*10:0,enchant[(status.level-1)%5] ?? 0,status.vals?.[2] ?? 0]},
  modify(status,self){self.baseAtk+=status.vals?.[0] ?? 0;if(self.kind==='monster'){self.atkMin+=status.vals?.[0] ?? 0;self.atkMax+=status.vals?.[0] ?? 0}}
})
registerStatus('Deluge',{
  start({self,status}){return [self.element==='Water'?hp[(status.level-1)%5] ?? 0:0,enchant[(status.level-1)%5] ?? 0,status.vals?.[2] ?? 0]},
  bonuses:status=>[{kind:'maxHpPercent',percent:status.vals?.[0] ?? 0}],
  modify(status,self){if(self.kind==='monster')self.maxHp+=Math.trunc(self.maxHp*(status.vals?.[0] ?? 0)/100)}
})
registerStatus('Violentgale',{
  start({self,status}){return [self.element==='Wind'?status.level*3:0,enchant[(status.level-1)%5] ?? 0,status.vals?.[2] ?? 0]},
  modify(status,self){self.flee+=status.vals?.[0] ?? 0}
})
// ref: status.cpp:10910-10912; skill.cpp:2863-2875. It absorbs direct spells, including each Water Ball.
registerStatus('MagicRod',{priority:-1000,start:({status})=>[status.level*20],onDamageTaken({step,self,status},hit){
  const skill=hit.skillId===null?undefined:step.data.skill(hit.skillId)
  if(hit.kind!=='magic'||skill===undefined||skill.targetType==='Ground')return hit
  const level=hit.skillLevel ?? 1
  let restored=Math.trunc((skillLevel(skill.requires.spCost,level) ?? 0)*(status.vals?.[0] ?? 20*status.level)/100)
  if(skill.id===86&&level>1)restored=Math.trunc(restored/((level|1)*(level|1)))
  self.sp=Math.min(self.maxSp,self.sp+restored)
  return {...hit,amount:0,blocked:true}
}})
// vals [chosen spell, maximum spell level, proc percent]. ref: battle.cpp:7489-7529.
registerStatus('Autospell',{onAttackLanded({step,self,status},hit){
  if(hit.kind!=='weapon'||hit.skillId!==null||step.rng.int(0,99)>=(status.vals?.[2] ?? 5+2*status.level))return
  const id=status.vals?.[0],skill=id===undefined?undefined:step.data.skill(id)
  const target=[...step.enc.players,...step.enc.monsters].find(target=>target.id===hit.targetId)
  if(skill===undefined||target===undefined||target.hp<=0||skillDisabled(step.enc,skill.id))return
  let level=status.vals?.[1] ?? 1
  const roll=step.rng.int(0,99)
  if(level>1){if(roll>=50)level=Math.trunc(level/2);else if(roll>=15)level--}
  const cost=Math.trunc((skillLevel(skill.requires.spCost,level) ?? 0)*2/3)
  if(self.sp<cost)return
  self.sp-=cost
  castTriggeredSkill(step,self,target,skill.id,level)
  self.skillReadyAtMs=Math.max(self.skillReadyAtMs ?? 0,step.atMs+afterCastDelayMs(self,skill,level))
}})
