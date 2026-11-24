import type {GameData} from '../data/game-data.ts'
import {hasSkillHandler} from './registry.ts'

export function skillCoverage(data:GameData,jobs:readonly string[],skipped:Readonly<Record<string,unknown>>,stage6:readonly string[]):string[] {
  const issues=new Set<string>(),later=new Set(stage6)
  for(const job of jobs){
    const tree=data.skillTree(job)
    if(tree===undefined){issues.add(`${job}: missing skill tree`);continue}
    for(const entry of tree.skills){
      const skill=data.skill(entry.skillId)
      if(skill===undefined){issues.add(`${entry.skillId}: missing skill data`);continue}
      // Imported family/wedding skills are outside the measured six job lines and the no-baby contract.
      if(skill.aegisName.startsWith('WE_'))continue
      const count=Number(hasSkillHandler(skill.id))+Number(Object.hasOwn(skipped,skill.aegisName))+Number(later.has(skill.aegisName))
      if(count!==1) issues.add(`${skill.aegisName}: ${count===0?'missing implementation':'overlapping implementation/skip/stage6'}`)
    }
  }
  return [...issues].sort()
}
