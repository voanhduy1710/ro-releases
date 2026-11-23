import type { Character } from '../state/types.ts'
import { loadTestData } from '../data/test-data.ts'
import { dressed } from '../equipment/test-kit.ts'
import { openDraft } from '../engine/draft.ts'
import { worldOver } from '../engine/fight-world.ts'
import { playerFighter } from '../engine/fighter.ts'
import { startEncounter } from '../fight/encounter.ts'
import { monsterOf } from '../fight/test-kit.ts'
import type { FightStep } from '../fight/world.ts'
import { createRng } from '../rng.ts'

/** Real draft/world for status tests, so derived player stats are rebuilt through the production path. */
export function statusFight(changes: Partial<Character> = {}, mobId = 1002) {
  const data=loadTestData()
  const {character,state}=dressed('Knight',{}, {baseLevel:50,stats:{str:30,agi:30,vit:30,int:30,dex:30,luk:30},...changes})
  const draft=openDraft(state)
  const fighter=playerFighter(character,state,data)
  const enc=startEncounter([{...fighter,hp:fighter.maxHp,sp:fighter.maxSp}],[monsterOf(data,mobId)],0,data)
  const step: FightStep={enc,data,rng:createRng(7),atMs:0,events:[],partyId:null,world:worldOver(draft,data)}
  return {step,enc,player:enc.players[0]!,monster:enc.monsters[0]!,draft}
}
