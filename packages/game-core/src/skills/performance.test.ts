import { describe, expect, it } from 'vitest'
import { addCharacter, debugGame } from '../engine/test-kit.ts'
import { loadTestData } from '../data/test-data.ts'
import { openDraft } from '../engine/draft.ts'
import { worldOver } from '../engine/fight-world.ts'
import { playerFighter } from '../engine/fighter.ts'
import { startEncounter } from '../fight/encounter.ts'
import { monsterOf } from '../fight/test-kit.ts'
import { createRng } from '../rng.ts'
import type { FightStep } from '../fight/world.ts'
import { ensemblePartner, startPerformance } from './performance.ts'
import { applyStatus, hasStatus, tickStatusesAt } from '../statuses/engine.ts'
import { reportDeath } from '../fight/damage.ts'
import { canAttack } from '../fight/targeting.ts'
import { writeBackPlayers } from '../engine/write-back.ts'

function fixture(name='BD_LULLABY',levels=[1,1]) {
  const data=loadTestData(),skill=data.skillByName(name)!
  let {state}=addCharacter(debugGame(),data,{job:'Bard',baseLevel:70,jobLevel:40})
  state=addCharacter(state,data,{job:'Dancer',baseLevel:70,jobLevel:40}).state
  state.characters.c1={...state.characters.c1!,partyId:'p1',skills:{[skill.id]:levels[0]!}}
  state.characters.c2={...state.characters.c2!,gender:'Female',partyId:'p1',skills:{[skill.id]:levels[1]!}}
  state.account.storage.pieces.i100={id:'i100',itemId:1901,refine:0,cards:[]}
  state.account.storage.pieces.i101={id:'i101',itemId:1950,refine:0,cards:[]}
  state.characters.c1.equipment={rightHand:'i100'}
  state.characters.c2.equipment={rightHand:'i101'}
  const draft=openDraft(state)
  const enc=startEncounter(['c1','c2'].map(id=>playerFighter(state.characters[id]!,state,data)),[monsterOf(data,1002)],0,data)
  const bard=enc.players[0]!,dancer=enc.players[1]!
  bard.weapon={...bard.weapon,type:'Musical'}
  dancer.weapon={...dancer.weapon,type:'Whip'}
  bard.attackRangeCells=1;dancer.attackRangeCells=5
  const step:FightStep={enc,data,rng:createRng(7),world:worldOver(draft,data),atMs:0,events:[],partyId:'p1'}
  return {step,bard,dancer,skill,draft}
}

describe('paired performances without coordinates',()=>{
  it('accepts a zero-SP or silenced partner but refuses a partner who cannot move (skill.cpp:7975-7983)',()=>{
    const f=fixture()
    f.dancer.sp=0
    expect(ensemblePartner(f.step,f.bard,f.skill.id)).toBe(f.dancer)
    f.dancer.statuses={Silence:{level:1,endsAtMs:10000}}
    expect(ensemblePartner(f.step,f.bard,f.skill.id)).toBe(f.dancer)
    f.dancer.statuses={Ankle:{level:1,endsAtMs:10000}}
    expect(ensemblePartner(f.step,f.bard,f.skill.id)).toBeNull()
  })
  it('finds the other class across rows, averages levels, and prevents normal attacks',()=>{
    const f=fixture('BD_SIEGFRIED',[5,3])
    expect(ensemblePartner(f.step,f.bard,f.skill.id)).toBe(f.dancer)
    expect(startPerformance(f.step,f.bard,f.skill.id,5)).toBe(true)
    expect(f.bard.statuses.Dancing!.level).toBe(4)
    expect(f.dancer.statuses.Dancing!.level).toBe(4)
    expect(canAttack(f.bard,f.step.data)).toBe(false)
    expect(canAttack(f.dancer,f.step.data)).toBe(false)
  })
  it.each(['death','silence','sp'] as const)('ends both Lullaby performers together when one loses %s',reason=>{
    const f=fixture()
    expect(startPerformance(f.step,f.bard,f.skill.id,1)).toBe(true)
    f.step.events=[]
    if(reason==='death'){f.dancer.hp=0;reportDeath(f.step,f.dancer)}
    if(reason==='silence') applyStatus(f.step,f.dancer,'Silence',{source:f.bard,level:1,durationMs:5000,ratePer10000:10000,noRateDef:true,noTickDef:true})
    if(reason==='sp'){
      f.dancer.sp=1
      // Lullaby drains 1 SP when remaining seconds are divisible by four (:14423).
      for(let at=1000;at<=4000;at+=1000){f.step.atMs=at;f.step.enc.nowMs=at;tickStatusesAt(f.step)}
    }
    expect(hasStatus(f.bard,'Dancing')).toBe(false)
    expect(hasStatus(f.dancer,'Dancing')).toBe(false)
    const ended=f.step.events!.filter(e=>e.kind==='statusEnd'&&e.status==='Dancing')
    expect(ended).toHaveLength(2)
    expect(new Set(ended.map(e=>e.atMs)).size).toBe(1)
  })
  it('requires a living, mobile partner who knows the ensemble and holds an instrument',()=>{
    const f=fixture()
    f.dancer.weapon={...f.dancer.weapon,type:'Bow'}
    expect(ensemblePartner(f.step,f.bard,f.skill.id)).toBeNull()
    f.dancer.weapon={...f.dancer.weapon,type:'Whip'}
    f.dancer.statuses={Ankle:{endsAtMs:5000,level:1}}
    expect(startPerformance(f.step,f.bard,f.skill.id,1)).toBe(false)
    f.dancer.statuses={};f.dancer.hp=0
    expect(startPerformance(f.step,f.bard,f.skill.id,1)).toBe(false)
  })
  it('does not carry fight-only performances or stealth into a later fight, and keeps an ordinary buff',()=>{
    const f=fixture()
    startPerformance(f.step,f.bard,f.skill.id,1)
    f.bard.statuses={...f.bard.statuses,Hiding:{endsAtMs:10000,level:1},Blessing:{endsAtMs:10000,level:1}}
    writeBackPlayers(f.draft,f.step.enc)
    expect(f.draft.state.characters.c1!.statuses).toEqual({Blessing:{endsAtMs:10000,level:1}})
    expect(f.draft.state.characters.c2!.statuses).toEqual({})
  })
})
