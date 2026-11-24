import type {Stats} from '@ro-idle/game-data'
import type {Combatant} from '../state/types.ts'
import {statusFight} from '../statuses/test-kit.ts'
import {createRng} from '../rng.ts'
import type {SkillContext} from './registry.ts'
import {loadTestData} from '../data/test-data.ts'

/** Tests only: production handlers never import the disk-backed test data. */
export function skillTest(options:{job:string;baseLevel?:number;stats?:Partial<Stats>;skills?:Record<string,number>;target?:number|Partial<Combatant>;seed?:number}) {
  const data=loadTestData()
  const skills:Record<number,number>={}
  for(const [name,level] of Object.entries(options.skills ?? {})){
    const skill=data.skillByName(name)
    if(skill===undefined) throw new Error(`Unknown fixture skill ${name}`)
    skills[skill.id]=level
  }
  const fight=statusFight({job:options.job,baseLevel:options.baseLevel ?? 70,skills,
    stats:{str:1,agi:1,vit:1,int:1,dex:1,luk:1,...options.stats}},typeof options.target==='number'?options.target:1002)
  fight.player.skills=skills
  fight.draft.state.characters.c1={...fight.draft.state.characters.c1!,skills}
  if(typeof options.target==='object') Object.assign(fight.monster,options.target)
  fight.step.rng=createRng(options.seed ?? 7)
  const context=(name:string,level=skills[fight.step.data.skillByName(name)?.id ?? -1] ?? 1):SkillContext=>{
    const skill=fight.step.data.skillByName(name)
    if(skill===undefined) throw new Error(`Unknown fixture skill ${name}`)
    return {step:fight.step,enc:fight.enc,data:fight.step.data,rng:fight.step.rng,caster:fight.player,target:fight.monster,skill,level,nowMs:fight.step.atMs,emit:event=>fight.step.events?.push(event)}
  }
  return {...fight,context}
}
