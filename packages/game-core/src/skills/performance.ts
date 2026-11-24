import type { Combatant } from '../state/types.ts'
import type { FightStep } from '../fight/world.ts'
import { endStatuses, startStatus } from '../fight/status-changes.ts'
import { registerStatus } from '../statuses/registry.ts'
import { removeZone } from './zones.ts'
import {skillLevel} from './level.ts'
import {statusBlocks} from '../statuses/engine.ts'

function active(fighter:Combatant,name:string):boolean {return Object.keys(fighter.statuses).some(key=>key.toLowerCase()===name.toLowerCase())}
const bardJobs=new Set(['Bard','Clown']),dancerJobs=new Set(['Dancer','Gypsy'])
const instrument=(fighter:Combatant):boolean=>fighter.weapon.type==='Musical'||fighter.weapon.type==='Whip'
function able(step:Pick<FightStep,'data'>,fighter:Combatant):boolean {
  return fighter.hp>0 && fighter.sp>0 && !active(fighter,'Dancing') &&
    !Object.keys(fighter.statuses).some(name=>step.data.status(name)?.states.includes('NoCast'))
}
function partnerAble(step:Pick<FightStep,'data'>,fighter:Combatant):boolean {
  // Combatants in an encounter are standing and belong to that encounter's party.
  return fighter.hp>0&&!active(fighter,'Dancing')&&!statusBlocks(fighter,step.data,'NoMove')
}

/** Reference skill.cpp:7975-7986; adjacency is the plan's explicit exception. */
export function ensemblePartner(step:Pick<FightStep,'enc'|'data'>,performer:Combatant,skillId:number):Combatant|null {
  if(!able(step,performer)||!instrument(performer)) return null
  const partners=bardJobs.has(performer.job ?? '')?dancerJobs:dancerJobs.has(performer.job ?? '')?bardJobs:null
  if(partners===null) return null
  return step.enc.players.find(f=>f!==performer && partners.has(f.job ?? '') && partnerAble(step,f) && instrument(f) && (f.skills?.[skillId] ?? 0)>0) ?? null
}

/** Costs already belong to the cast pipeline; Dancing's periodic upkeep belongs to the status timer. */
export function startPerformance(step:FightStep,performer:Combatant,skillId:number,level:number):boolean {
  const skill=step.data.skill(skillId)
  if(skill===undefined || !able(step,performer)||!instrument(performer)) return false
  const ensemble=skill.flags.includes('IsEnsemble')
  const partner=ensemble?ensemblePartner(step,performer,skillId):null
  if(ensemble && partner===null) return false
  // Reference skill.cpp:8069 truncates the average; never substitute the skill's maximum level.
  const used=partner===null?level:Math.trunc((level+(partner.skills?.[skillId] ?? 0))/2)
  const duration=skillLevel(skill.duration1,used) ?? 0
  if(duration<=0) return false
  for(const [self,other] of partner===null?[[performer,performer]]:[[performer,partner],[partner,performer]]){
    startStatus(step,self!,'Dancing',{level:used,endsAtMs:step.atMs+duration,nextTickAtMs:step.atMs+1000,
      sourceId:other!.id,vals:[skillId,Math.trunc(duration/1000)]})
  }
  return true
}

export function stopPerformance(step:FightStep,performer:Combatant):void {endStatuses(step,performer,['Dancing'])}

/** status.cpp:14418-14463, non-RENEWAL: upkeep phase uses remaining duration, not elapsed time. */
function upkeepSeconds(name:string):number {
  if(['BD_RICHMANKIM','BD_DRUMBATTLEFIELD','BD_RINGNIBELUNGEN','BD_SIEGFRIED','BA_DISSONANCE','BA_ASSASSINCROSS','DC_UGLYDANCE'].includes(name)) return 3
  if(['BD_LULLABY','BD_ETERNALCHAOS','BD_ROKISWEIL','DC_FORTUNEKISS'].includes(name)) return 4
  if(['BD_INTOABYSS','BA_WHISTLE','DC_HUMMING','BA_POEMBRAGI','DC_SERVICEFORYOU'].includes(name)) return 5
  if(name==='BA_APPLEIDUN') return 6
  if(name==='DC_DONTFORGETME') return 10
  return 0
}

registerStatus('Dancing',{
  tickMs:1000,
  tick({step,self,name,status}){
    const skillId=status.vals?.[0],skill=skillId===undefined?undefined:step.data.skill(skillId)
    if(skill===undefined) {stopPerformance(step,self);return}
    const remaining=Math.max(Math.ceil((status.endsAtMs-step.atMs)/1000),0)
    if(remaining<=0) return
    const interval=upkeepSeconds(skill.aegisName)
    if(interval>0 && remaining%interval===0){
      const cost=active(self,'Longing')?3:1
      if(self.sp<cost){stopPerformance(step,self);return}
      self.sp-=cost
      if(self.sp===0){stopPerformance(step,self);return}
    }
    self.statuses={...self.statuses,[name]:{...self.statuses[name]!,vals:[skill.id,remaining]}}
  },
  end({step,self,status}){
    const partner=step.enc.players.find(f=>f.id===status.sourceId && f!==self)
    if(partner!==undefined){
      const dancing=Object.entries(partner.statuses).find(([key])=>key.toLowerCase()==='dancing')?.[1]
      if(dancing?.sourceId===self.id) stopPerformance(step,partner)
    }
    for(const zone of [...(step.enc.zones ?? [])]) if(zone.ownerId===self.id && zone.skillId===status.vals?.[0]) removeZone(step,zone.id,'removed')
  }
})
