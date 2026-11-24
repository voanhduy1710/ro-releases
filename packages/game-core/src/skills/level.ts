import type {SkillElement} from '@ro-idle/game-data'

/** reference/src/map/skill.hpp:43; skill.cpp:161-173 skill_get_lv. Element ids: map.hpp:390-406. */
export const SERVER_SKILL_LEVELS=13
const elements:readonly (SkillElement|null)[]=['Neutral','Water','Earth','Fire','Wind','Poison','Holy','Dark','Ghost','Undead',null,null,'Weapon','Endowed','Random']

export function skillLevel(values:readonly number[]|undefined,level:number):number|undefined
export function skillLevel(values:readonly SkillElement[]|undefined,level:number):SkillElement|undefined
export function skillLevel(values:readonly (number|SkillElement)[]|undefined,level:number):number|SkillElement|undefined {
  if(values===undefined)return undefined
  if(!Number.isSafeInteger(level)||level<1)return undefined
  const stored=values[Math.min(level,SERVER_SKILL_LEVELS)-1]
  if(stored===undefined)return undefined
  const numeric=(value:number|SkillElement|undefined):number|undefined=>typeof value==='number'?value:value===undefined?undefined:elements.indexOf(value)
  const c=numeric(stored)
  if(level<=SERVER_SKILL_LEVELS||c===undefined||c<=1)return stored
  const a=numeric(values[SERVER_SKILL_LEVELS-3]),b=numeric(values[SERVER_SKILL_LEVELS-2])
  if(a===undefined||b===undefined)return undefined
  // C++ truncates each signed integer division separately; combining the halves changes odd slopes.
  const result=c+Math.trunc((level-SERVER_SKILL_LEVELS+1)*(b-a)/2)+Math.trunc((level-SERVER_SKILL_LEVELS)*(c-b)/2)
  return typeof stored==='number'?result:elements[result] ?? undefined
}
