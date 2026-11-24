import type {GameState,Party,Encounter} from '../state/types.ts'
import type {PartyRun,Run} from './party-run.ts'
import {playerFighter} from './fighter.ts'
import {tickStatusesAt} from '../statuses/engine.ts'
import {writeBackPlayers} from './write-back.ts'

/** Noncombat status events share the same global clock and party tie order as fights. */
export function nextPartyStatusAt(party:Party,state:GameState):number {
  let next=Infinity
  for(const id of party.members){
    const character=state.characters[id]
    if(character===undefined||character.hp<=0) continue
    for(const status of Object.values(character.statuses))next=Math.min(next,status.endsAtMs,status.nextTickAtMs ?? Infinity)
  }
  return next===Infinity?next:Math.max(state.clockMs,next)
}

export function tickPartyStatuses(run:Run,partyRun:PartyRun,atMs:number):void {
  const players=partyRun.party.members.flatMap(id=>{
    const character=run.draft.state.characters[id]
    return character===undefined||character.hp<=0?[]:[{...playerFighter(character,run.draft.state,run.data)}]
  })
  const enc:Encounter={startedAtMs:atMs,nowMs:atMs,players,monsters:[],next:{},damageBy:{},tankedBy:{}}
  tickStatusesAt({enc,data:run.data,rng:run.rng,world:run.world,events:partyRun.events,partyId:partyRun.party.id,atMs})
  writeBackPlayers(run.draft,enc)
}
