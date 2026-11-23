import type {Stats} from '@ro-idle/game-data'
import {addCharacter,debugGame} from '../../engine/test-kit.ts'
import {loadTestData} from '../../data/test-data.ts'
import {openDraft} from '../../engine/draft.ts'
import {worldOver} from '../../engine/fight-world.ts'
import {playerFighter} from '../../engine/fighter.ts'
import {startEncounter} from '../../fight/encounter.ts'
import {monsterOf} from '../../fight/test-kit.ts'
import {createRng} from '../../rng.ts'
import {tickZonesAt} from '../zones.ts'
import {tickStatusesAt} from '../../statuses/engine.ts'
import type {FightStep} from '../../fight/world.ts'
import type {SkillContext} from '../registry.ts'
import type {Combatant} from '../../state/types.ts'

type Member={job:string;stats?:Partial<Stats>;skills?:Record<string,number>;weapon?:number;female?:boolean}
const BASE:Stats={str:1,agi:1,vit:1,int:1,dex:1,luk:1}

/**
 * Tests only: a real party (characters in a draft, so statuses rebuild players through the production path) of
 * performers and allies against one monster. Job level 1 keeps job stat bonuses out of the fixed numbers.
 */
export function troupe(members:Member[],mobId=1002) {
  const data=loadTestData()
  let state=debugGame()
  const ids:string[]=[]
  for(const member of members){
    const added=addCharacter(state,data,{job:member.job,baseLevel:70,jobLevel:1})
    state=added.state;ids.push(added.id)
  }
  members.forEach((member,i)=>{
    const id=ids[i]!,skills:Record<number,number>={}
    for(const [name,level] of Object.entries(member.skills ?? {})){
      const skill=data.skillByName(name)
      if(skill===undefined) throw new Error(`Unknown fixture skill ${name}`)
      skills[skill.id]=level
    }
    const equipment:Record<string,string>={}
    if(member.weapon!==undefined){state.account.storage.pieces[`w${i}`]={id:`w${i}`,itemId:member.weapon,refine:0,cards:[]};equipment.rightHand=`w${i}`}
    state.characters[id]={...state.characters[id]!,partyId:'p1',gender:member.female===true?'Female':'Male',skills,equipment,stats:{...BASE,...member.stats}}
  })
  const draft=openDraft(state)
  const players=ids.map(id=>{const fighter=playerFighter(state.characters[id]!,state,data);return {...fighter,hp:fighter.maxHp,sp:fighter.maxSp}})
  const enc=startEncounter(players,[monsterOf(data,mobId)],0,data)
  const step:FightStep={enc,data,rng:createRng(7),world:worldOver(draft,data),atMs:0,events:[],partyId:'p1'}
  const context=(caster:Combatant,name:string,level:number,target:Combatant|null=enc.monsters[0]!):SkillContext=>{
    const skill=data.skillByName(name)
    if(skill===undefined) throw new Error(`Unknown fixture skill ${name}`)
    return {step,enc,data,rng:step.rng,caster,target,skill,level,nowMs:step.atMs,emit:event=>step.events?.push(event)}
  }
  const at=(ms:number)=>{step.atMs=ms;enc.nowMs=ms;tickZonesAt(step);tickStatusesAt(step)}
  return {step,enc,data,draft,players:enc.players,monster:enc.monsters[0]!,context,at}
}
