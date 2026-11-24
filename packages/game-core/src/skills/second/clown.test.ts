import {describe,expect,it} from 'vitest'
import {skillTest} from '../testkit.ts'
import {skillHandler} from '../registry.ts'
import {skillProblem} from '../pipeline.ts'
import {skillCoverage} from '../coverage.ts'
import {startStatus} from '../../fight/status-changes.ts'
import {canAttack} from '../../fight/targeting.ts'
import {reportDeath} from '../../fight/damage.ts'
import {statusResist} from '../../statuses/resistance.ts'
import {monsterCombatant} from '../../combat/monster.ts'
import {bonusValue} from '../../equipment/bonus-set.ts'
import type {Combatant} from '../../state/types.ts'
import {troupe} from './performer-test-kit.ts'
import {writeBackPlayers} from '../../engine/write-back.ts'
import {tarotCard} from './clown.ts'
import '../all.ts'

const VIOLIN=1901,ROPE=1950
const CLOWN={str:40,agi:30,vit:20,int:10,dex:60,luk:3}

describe('Clown and Gypsy reference skills',()=>{
  it.each([[1,300],[10,1200]])('Vulcan Arrow %i deals %i percent (vulcanarrow.cpp:18)',(level,percent)=>{
    const f=skillTest({job:'Clown',stats:{dex:150},target:{hp:100000,maxHp:100000,def:0,def2:0,flee:0,element:'Neutral',size:'Medium'}})
    f.player.baseAtk=0;f.player.arrowAtk=0;f.player.weapon={atk:100,level:1,type:'Musical',element:'Neutral',refine:0}
    const ctx=f.context('CG_ARROWVULCAN',level);skillHandler(ctx.skill.id)!.use(ctx)
    expect(f.step.events!.filter(e=>e.kind==='skillDamage').reduce((sum,e)=>sum+(e.kind==='skillDamage'?e.damage:0),0)).toBe(Math.trunc(percent/9)*9)
  })

  describe('Marionette Control',()=>{
    function puppets(targetJob='Knight',female=false,targetStats={str:90}){
      const f=troupe([{job:'Clown',stats:CLOWN,weapon:VIOLIN,skills:{CG_MARIONETTE:1}},{job:targetJob,female,stats:targetStats}])
      return {...f,clown:f.players[0]!,ally:f.players[1]!}
    }
    function control(f:ReturnType<typeof puppets>){const ctx=f.context(f.clown,'CG_MARIONETTE',1,f.ally);skillHandler(ctx.skill.id)!.use(ctx)}
    it('lends half the caster\'s own stat points, capped at 99 on the target, and costs the caster 1000 MaxHP (status.cpp:11377-11414, 3176)',()=>{
      const f=puppets(),before={...f.clown.stats},target={...f.ally.stats},hp=f.clown.maxHp
      control(f)
      expect(f.clown.statuses.Marionette!.vals).toEqual([20,15,10,5,30,1])
      expect(f.ally.statuses.Marionette2!.vals).toEqual([99-target.str,15,10,5,30,1])
      expect(f.clown.stats).toEqual({str:before.str-20,agi:before.agi-15,vit:before.vit-10,int:before.int-5,dex:before.dex-30,luk:before.luk-1})
      expect(f.ally.stats).toMatchObject({str:99,agi:target.agi+15,dex:target.dex+30})
      expect(bonusValue(f.clown.bonuses,'maxHp')).toBe(-1000)
      expect(f.clown.maxHp).toBeLessThan(hp)
    })
    it('cast again on the same target ends both halves; the death of either ends the pair (marionettecontrol.cpp:37-39; status.cpp:13700-13711)',()=>{
      const f=puppets();control(f);control(f)
      expect([f.clown.statuses.Marionette,f.ally.statuses.Marionette2]).toEqual([undefined,undefined])
      const g=puppets();control(g)
      g.ally.hp=0;reportDeath(g.step,g.ally)
      expect([g.clown.statuses.Marionette,g.ally.statuses.Marionette2]).toEqual([undefined,undefined])
    })
    it('never outlives the fight: both halves are left out when the fighters are written back (status.cpp:14541-14550)',()=>{
      const f=puppets();control(f)
      writeBackPlayers(f.draft,f.enc)
      expect(Object.keys(f.draft.state.characters[f.clown.id]!.statuses)).not.toContain('Marionette')
      expect(Object.keys(f.draft.state.characters[f.ally.id]!.statuses)).not.toContain('Marionette2')
    })
    it('fails at no cost on a performer of the same sex or a cursed target (marionettecontrol.cpp:20-28)',()=>{
      const f=puppets('Bard'),sp=f.clown.sp;f.clown.sp-=100
      control(f)
      expect(f.ally.statuses.Marionette2).toBeUndefined()
      expect(f.clown.sp).toBe(sp)
      const g=puppets('Gypsy',true);control(g)
      expect(g.ally.statuses.Marionette2).toBeDefined()
      const h=puppets();startStatus(h.step,h.ally,'Curse',{level:1,endsAtMs:60000});control(h)
      expect(h.ally.statuses.Marionette2).toBeUndefined()
    })
    it('while under it the caster may only cast Marionette, and its target may not (status.cpp:2178-2179)',()=>{
      const f=puppets('Clown',true,{str:1});control(f)
      const caster=f.step.world!.character(f.clown.id)!,target=f.step.world!.character(f.ally.id)!
      const vulcan=f.data.skillByName('CG_ARROWVULCAN')!.id,marionette=f.data.skillByName('CG_MARIONETTE')!.id
      caster.skills[vulcan]=1;target.skills[marionette]=1;f.clown.skills={...f.clown.skills,[vulcan]:1};f.ally.skills={...f.ally.skills,[marionette]:1}
      expect(skillProblem(caster,f.clown,{kind:'skill',skillId:vulcan,level:1},f.enc,f.data,0,null,f.monster)).toBe('state')
      expect(skillProblem(target,f.ally,{kind:'skill',skillId:marionette,level:1},f.enc,f.data,0,null,f.clown)).toBe('state')
    })
  })

  describe('Longing for Freedom',()=>{
    function ensemble(){
      const skills={BD_DRUMBATTLEFIELD:1,CG_LONGINGFREEDOM:3}
      const f=troupe([{job:'Clown',weapon:VIOLIN,skills},{job:'Gypsy',female:true,weapon:ROPE,skills}])
      return {...f,clown:f.players[0]!,gypsy:f.players[1]!}
    }
    function use(f:ReturnType<typeof ensemble>,performer:Combatant,name:string,level:number){const ctx=f.context(performer,name,level,performer);skillHandler(ctx.skill.id)!.use(ctx)}
    it('lets an ensemble performer attack at a 500 - 100 x level ASPD penalty (status.cpp:11076-11077, 8488-8489)',()=>{
      const f=ensemble();use(f,f.clown,'BD_DRUMBATTLEFIELD',1)
      expect(canAttack(f.clown,f.data)).toBe(false)
      const delay=f.clown.attackDelayMs
      use(f,f.clown,'CG_LONGINGFREEDOM',3)
      expect(f.clown.statuses.Longing).toMatchObject({level:3,endsAtMs:180000,vals:[200]})
      expect(canAttack(f.clown,f.data)).toBe(true)
      expect(f.clown.attackDelayMs).toBeGreaterThan(delay)
    })
    it('does nothing outside an ensemble (longingforfreedom.cpp:19-20)',()=>{
      const f=ensemble();use(f,f.clown,'CG_LONGINGFREEDOM',3)
      expect(f.clown.statuses.Longing).toBeUndefined()
    })
  })

  describe('Tarot Card of Fate',()=>{
    it('draws the 14 cards at the official chances (tarotcardoffate.cpp:67-82)',()=>{
      const counts=Array.from({length:14},()=>0)
      for(let roll=0;roll<100;roll++)counts[tarotCard(roll)-1]!++
      expect(counts).toEqual([10,10,10,7,10,15,1,6,5,8,1,2,5,10])
    })
    function tarot(rolls:number[],level=5){
      const f=troupe([{job:'Clown',weapon:VIOLIN,skills:{CG_TAROTCARD:level}}])
      const monster=f.monster;monster.hp=monster.maxHp=100000;monster.sp=50;monster.level=1;monster.mdef=0;monster.stats={...monster.stats,vit:0,int:0,luk:1}
      const queue=[...rolls],rates:number[]=[]
      f.step.rng={...f.step.rng,int:()=>queue.shift() ?? 0,chance:rate=>{rates.push(rate);return true}}
      const clown=f.players[0]!,sp=clown.sp
      const ctx=f.context(clown,'CG_TAROTCARD',level);skillHandler(ctx.skill.id)!.use(ctx)
      return {...f,clown,sp,monster,rates}
    }
    const names=(fighter:Combatant)=>Object.keys(fighter.statuses).sort()
    it('works when rnd()%100 is at most 8 x level; a failure refunds its SP (tarotcardoffate.cpp:33-41)',()=>{
      const f=tarot([41,95]);expect(f.monster.hp).toBe(100000);expect(f.clown.sp).toBe(Math.min(f.clown.maxSp,f.sp+40))
      const g=tarot([40,37]);expect(names(g.monster)).toEqual(['Incatkrate'])
    })
    it('1 The Fool sets SP to 0',()=>{expect(tarot([0,0]).monster.sp).toBe(0)})
    it('2 The Magician halves MATK for 30 s',()=>{expect(tarot([0,10]).monster.statuses.Incmatkrate).toMatchObject({level:-50,endsAtMs:30000})})
    it('3 The High Priestess removes buffs but not NoClearbuff ones (status.cpp:15324-15363)',()=>{
      const f=troupe([{job:'Clown',weapon:VIOLIN,skills:{CG_TAROTCARD:5}}]),monster=f.monster
      startStatus(f.step,monster,'Blessing',{level:10,endsAtMs:60000});startStatus(f.step,monster,'Incatkrate',{level:10,endsAtMs:60000})
      const queue=[0,20];f.step.rng={...f.step.rng,int:()=>queue.shift() ?? 0}
      const ctx=f.context(f.players[0]!,'CG_TAROTCARD',5);skillHandler(ctx.skill.id)!.use(ctx)
      expect(names(monster)).toEqual(['Incatkrate'])
    })
    it('4 The Chariot deals 1000',()=>{expect(tarot([0,30]).monster.hp).toBe(99000)})
    it('5 Strength halves ATK',()=>{expect(tarot([0,37]).monster.statuses.Incatkrate).toMatchObject({level:-50})})
    it('6 The Lovers heals 2000',()=>{
      const f=troupe([{job:'Clown',weapon:VIOLIN,skills:{CG_TAROTCARD:5}}]);f.monster.hp=f.monster.maxHp=100000;f.monster.hp=50000
      const queue=[0,47];f.step.rng={...f.step.rng,int:()=>queue.shift() ?? 0}
      const ctx=f.context(f.players[0]!,'CG_TAROTCARD',5);skillHandler(ctx.skill.id)!.use(ctx)
      expect(f.monster.hp).toBe(52000)
    })
    it('7 Wheel of Fortune draws two more cards',()=>{expect(tarot([0,62,83,84]).monster.hp).toBe(100000-4444*2)})
    it.each([[0,'Ankle'],[1,'Freeze'],[2,'StoneWait']])('8 The Hanged Man %i starts %s',(pick,status)=>{
      const f=tarot([0,63,pick]);expect(names(f.monster)).toEqual([status])
      if(status==='StoneWait') expect(f.monster.statuses.StoneWait).toMatchObject({endsAtMs:100,vals:[19900]})
      if(status==='Ankle') expect(f.monster.statuses.Ankle!.endsAtMs).toBe(30000)
    })
    it('9 Death leaves 1 HP and SP, curses and poisons',()=>{
      const f=tarot([0,69]);expect([f.monster.hp,f.monster.sp]).toEqual([1,1]);expect(names(f.monster)).toEqual(['Curse','Poison'])
    })
    it('10 Temperance confuses (no effect without a map)',()=>{expect(names(tarot([0,74]).monster)).toEqual(['Confusion'])})
    it('11 The Devil deals 6666, halves ATK and MATK, and curses at level percent',()=>{
      const f=tarot([0,82],3);expect(f.step.events!.find(e=>e.kind==='skillDamage')).toMatchObject({damage:6666})
      expect(names(f.monster)).toEqual(['Curse','Incatkrate','Incmatkrate'])
      // Starting a status rebuilds the monster from its data, so the Curse roll meets the plain Poring.
      expect(f.rates).toEqual([statusResist(f.clown,monsterCombatant(f.data.mob(1002)!,'probe'),'Curse',300,30000).ratePer10000])
    })
    it('12 The Tower deals 4444',()=>{expect(tarot([0,83]).monster.hp).toBe(95556)})
    it('13 The Star stuns',()=>{expect(names(tarot([0,85]).monster)).toEqual(['Stun'])})
    it('14 The Sun lowers ATK, MATK, HIT, FLEE and DEF by 20 percent',()=>{
      const f=tarot([0,90])
      expect(Object.entries(f.monster.statuses).map(([name,s])=>[name,s.level]).sort()).toEqual([['Incatkrate',-20],['Incdefrate',-20],['Incfleerate',-20],['Inchitrate',-20],['Incmatkrate',-20]])
    })
  })

  it('implements every Clown and Gypsy skill but the skip list (CG_MOONLIT, CG_HERMODE)',()=>{
    const data=troupe([{job:'Clown'}]).data
    expect(skillCoverage(data,['Clown','Gypsy'],{CG_MOONLIT:{},CG_HERMODE:{}},[]).filter(issue=>issue.startsWith('CG_'))).toEqual([])
  })
})
