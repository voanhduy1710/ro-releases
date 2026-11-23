import {registerStatus} from '../registry.ts'
import {fixedHit} from '../../fight/damage.ts'
import {endStatuses} from '../../fight/status-changes.ts'

/**
 * Counter Instinct (status.cpp:11434-11438): vals [level, chance 15 x level %, 3 reflections], until used up.
 * A weapon hit from a monster, or from a player holding a dagger, a one-handed or a two-handed sword, is halved
 * at that chance and the halved damage is dealt back to the attacker; each reflection uses one (battle.cpp:5176-5194).
 */
registerStatus('Rejectsword',{
  start({status}){return [status.level,15*status.level,3]},
  onDamageTaken({step,self,name,status},hit){
    if(hit.kind!=='weapon'||hit.amount<=0) return hit
    const source=[...step.enc.players,...step.enc.monsters].find(f=>f.id===hit.sourceId)
    if(source===undefined||source===self) return hit
    if(source.kind==='player'&&!['Dagger','1hSword','2hSword'].includes(source.weapon.type)) return hit
    const vals=status.vals ?? []
    if(step.rng.int(0,99)>=(vals[1] ?? 15*status.level)) return hit
    const amount=Math.trunc(hit.amount*50/100)
    fixedHit(step,self,source,amount,390)
    const left=(vals[2] ?? 3)-1,current=self.statuses[name]
    if(left<=0) endStatuses(step,self,[name])
    else if(current!==undefined) self.statuses={...self.statuses,[name]:{...current,vals:[vals[0] ?? status.level,vals[1] ?? 15*status.level,left]}}
    return {...hit,amount}
  }
})

// Preserve keeps Plagiarism from copying anything (skill.cpp:805, 2541; skills/plagiarism.ts).
registerStatus('Preserve',{})
