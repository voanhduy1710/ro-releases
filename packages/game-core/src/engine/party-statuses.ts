import type {CharacterId,GameState,Party,Encounter} from '../state/types.ts'
import type {PartyRun,Run} from './party-run.ts'
import {playerFighter} from './fighter.ts'
import {tickStatusesAt} from '../statuses/engine.ts'
import {writeBackPlayers} from './write-back.ts'

/**
 * The members whose statuses tick outside a fight: all of them while the party is in none; during a fight, those not
 * in it (they joined after it began, owner answer 2026-11-30; the fighters' statuses tick inside the fight).
 */
function outOfFight(party:Party):readonly CharacterId[] {
  const fighters=party.encounter?.players
  return fighters===undefined?party.members:party.members.filter(id=>!fighters.some(fighter=>fighter.id===id))
}

/** Noncombat status events share the same global clock and party tie order as fights. */
export function nextPartyStatusAt(party:Party,state:GameState):number {
  let next=Infinity
  for(const id of outOfFight(party)){
    const character=state.characters[id]
    if(character===undefined||character.hp<=0) continue
    for(const status of Object.values(character.statuses))next=Math.min(next,status.endsAtMs,status.nextTickAtMs ?? Infinity)
  }
  return next===Infinity?next:Math.max(state.clockMs,next)
}

export function tickPartyStatuses(run:Run,partyRun:PartyRun,atMs:number):void {
  const players=outOfFight(partyRun.party).flatMap(id=>{
    const character=run.draft.state.characters[id]
    return character===undefined||character.hp<=0?[]:[{...playerFighter(character,run.draft.state,run.data)}]
  })
  const enc:Encounter={startedAtMs:atMs,nowMs:atMs,players,monsters:[],next:{},damageBy:{},tankedBy:{}}
  tickStatusesAt({enc,data:run.data,rng:run.rng,world:run.world,events:partyRun.events,partyId:partyRun.party.id,atMs})
  writeBackPlayers(run.draft,enc)
}
