import type {Character,Combatant} from '../state/types.ts'
import type {FightStep} from '../fight/world.ts'
import {statusEntry} from '../statuses/registry.ts'

/** RG_PLAGIARISM. */
export const PLAGIARISM_ID=225

/** ref: db/pre-re/skill_db.yml, every skill whose CopyFlags.Skill has Plagiarism: true. */
const COPYABLE=new Set([5,7,11,13,14,15,17,18,19,20,21,24,28,42,46,47,52,54,62,68,69,70,77,79,80,81,83,84,85,86,88,89,90,91,
  116,121,122,123,141,148,152,156,212,229,230,250,251,253,254,263,266,267,271,272,337,421,526,527,528,529,530,531,534,
  535,536,537,539,540,541,542,1001,1004,1006,1009,1015,3008])

export function plagiarismCopies(skillId:number):boolean {return COPYABLE.has(skillId)}

/** The level at which a character may use its copied skill: the copy's level, never above Plagiarism (pc.cpp:2406-2414). */
export function copiedLevel(character:Character,skillId:number):number {
  const copied=character.copiedSkill
  if(copied==null||copied.skillId!==skillId) return 0
  return Math.max(0,Math.min(copied.level,character.skills[PLAGIARISM_ID] ?? 0))
}

/**
 * A player took damage from a skill: Plagiarism copies it (skill.cpp:3146-3148, 2534-2600, 790-815) when the blow
 * did damage and did not kill, the skill is copyable, the player has not learned it, and Preserve is not on. The
 * new copy replaces the old one, at the skill's level capped by Plagiarism's.
 */
export function plagiarize(step:FightStep,target:Combatant,skillId:number,level:number,damage:number):void {
  if(target.kind!=='player'||damage<=0||target.hp<=0||!COPYABLE.has(skillId)) return
  const character=step.world?.character(target.id)
  const plagiarism=character?.skills[PLAGIARISM_ID] ?? 0
  if(character===undefined||plagiarism<=0||(character.skills[skillId] ?? 0)>0) return
  if(statusEntry(target.statuses,'Preserve')!==undefined) return
  const copied={skillId,level:Math.min(level,plagiarism)}
  if(character.copiedSkill?.skillId===copied.skillId&&character.copiedSkill.level===copied.level) return
  step.world?.copySkill?.(target.id,copied)
}
