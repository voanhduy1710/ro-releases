import {describe,expect,it} from 'vitest'
import {skillTest} from '../testkit.ts'
import {skillHandler,hasSkillHandler} from '../registry.ts'
import {stopPerformance} from '../performance.ts'
import {troupe} from './performer-test-kit.ts'
import type {Combatant} from '../../state/types.ts'
import './bard.ts'

const VIOLIN=1901,BOW=1701
const BARD={str:1,agi:50,vit:40,int:50,dex:54,luk:30} // Bard job level 1 adds DEX +1
function band(lesson=0,allyWeapon?:number,allyJob='Knight'){
  const f=troupe([{job:'Bard',stats:BARD,weapon:VIOLIN,skills:lesson>0?{BA_MUSICALLESSON:lesson}:{}},{job:allyJob,...(allyWeapon===undefined?{}:{weapon:allyWeapon})}])
  f.monster.hp=f.monster.maxHp=100000
  return {...f,bard:f.players[0]!,ally:f.players[1]!}
}
function cast(f:ReturnType<typeof band>,name:string,level:number){const ctx=f.context(f.bard,name,level,f.bard);skillHandler(ctx.skill.id)!.use(ctx)}

describe('Bard reference skills',()=>{
  it('a song already on a fighter is kept, whoever played it and at whatever level (skill.cpp:6573 `if (!sce)`)',()=>{
    const f=troupe([{job:'Bard',stats:BARD,weapon:VIOLIN},{job:'Bard',stats:BARD,weapon:VIOLIN},{job:'Knight'}])
    const [low,high,ally]=f.players as [Combatant,Combatant,Combatant]
    const play=(bard:Combatant,level:number)=>{const ctx=f.context(bard,'BA_WHISTLE',level,bard);skillHandler(ctx.skill.id)!.use(ctx)}
    play(low,1);play(high,10)
    expect(ally.statuses.Whistle).toMatchObject({level:1,sourceId:low.id})
  })
  it('the fixture Bard has the stats the expected numbers use',()=>{
    expect(band().bard.stats).toMatchObject({agi:50,vit:40,int:50,dex:55,luk:30})
  })
  function fixed(lesson=0){
    const f=skillTest({job:'Bard',stats:{dex:150},skills:lesson>0?{BA_MUSICALLESSON:lesson}:{},target:{hp:100000,maxHp:100000,def:0,def2:0,flee:0,element:'Neutral',size:'Medium'}})
    f.player.baseAtk=0;f.player.arrowAtk=0;f.player.weapon={atk:100,level:1,type:'Musical',element:'Neutral',refine:0}
    return f
  }
  it.each([[1,100],[5,260]])('Musical Strike %i deals %i percent (melodystrike.cpp:15)',(level,damage)=>{
    const f=fixed(),ctx=f.context('BA_MUSICALSTRIKE',level);skillHandler(ctx.skill.id)!.use(ctx)
    expect(f.step.events!.find(e=>e.kind==='skillDamage')).toMatchObject({damage})
  })
  it('Musical Lessons 10 adds 30 mastery attack with an instrument (battle.cpp:2381-2384)',()=>{
    const f=fixed(10),ctx=f.context('BA_MUSICALSTRIKE',1);skillHandler(ctx.skill.id)!.use(ctx)
    expect(f.step.events!.find(e=>e.kind==='skillDamage')).toMatchObject({damage:130})
  })
  it.each([[1,0,40],[1,10,50],[5,10,130]])('Dissonance %i with Lessons %i hits every monster for %i every 3 s (battle.cpp:6399-6400)',(level,lesson,damage)=>{
    const f=band(lesson);cast(f,'BA_DISSONANCE',level)
    expect(f.bard.statuses.Dancing).toBeDefined()
    // The first unit timer pass, 100 ms after placement, hits; then every 3 s (skill.cpp:6766-6771).
    f.at(99);expect(f.step.events!.some(e=>e.kind==='skillDamage')).toBe(false)
    f.at(100);f.at(3099);f.at(3100)
    expect(f.step.events!.filter(e=>e.kind==='skillDamage').map(e=>e.damage)).toEqual([damage,damage])
  })
  it.each([[1,2000,490],[5,4000,990]])('Frost Joker %i freezes enemies at %i and the party at a quarter after 3 s (unbarringoctave.cpp:12-19)',(level,enemyRate,partyRate)=>{
    const f=band();f.monster.level=70;f.monster.mdef=0;f.monster.stats={...f.monster.stats,luk:0}
    const rates:number[]=[];f.step.rng={...f.step.rng,chance:rate=>{rates.push(rate);return true}}
    const ctx=f.context(f.bard,'BA_FROSTJOKER',level,f.bard);skillHandler(ctx.skill.id)!.use(ctx)
    f.at(2900);expect(rates).toEqual([])
    f.at(3000)
    expect(rates).toEqual([partyRate,enemyRate])
    expect(f.ally.statuses.Freeze!.endsAtMs).toBe(3000+15000+300)
    expect(f.monster.statuses.Freeze!.endsAtMs).toBe(3000+12000+300)
    expect(f.bard.statuses.Freeze).toBeUndefined()
  })
  it('A Whistle 10 with Lessons 10 adds Flee 10 + 5 + 5 and perfect dodge 5 + 1 + 2 to the party, not the Bard (skill.cpp:5906-5911)',()=>{
    const f=band(10),flee=f.ally.flee,dodge=f.ally.perfectDodge,own=f.bard.flee
    cast(f,'BA_WHISTLE',10)
    expect(f.ally.statuses.Whistle!.vals).toEqual([20,8])
    expect(f.ally.flee).toBe(flee+20)
    expect(f.ally.perfectDodge).toBe(dodge+8)
    expect(f.bard.flee).toBe(own)
  })
  it('Assassin Cross of Sunset 10 with Lessons 10 gives a 5 + 10 + 2 + 5 percent quicken, nothing to a bow (skill.cpp:5954-5958)',()=>{
    const f=band(10),delay=f.ally.attackDelayMs
    cast(f,'BA_ASSASSINCROSS',10)
    expect(f.ally.statuses.Assncros!.vals).toEqual([220])
    expect(f.ally.attackDelayMs).toBeLessThan(delay)
    const g=band(10,BOW,'Hunter'),bowDelay=g.ally.attackDelayMs
    cast(g,'BA_ASSASSINCROSS',10)
    expect(g.ally.statuses.Assncros!.vals).toEqual([0])
    expect(g.ally.attackDelayMs).toBe(bowDelay)
  })
  it.each([[1,0,[8,13]],[10,0,[35,60]],[10,10,[45,80]]])('Poem of Bragi %i with Lessons %i gives cast/delay reductions %j (skill.cpp:5919-5927)',(level,lesson,vals)=>{
    const f=band(lesson);cast(f,'BA_POEMBRAGI',level)
    expect(f.ally.statuses.Poembragi!.vals).toEqual(vals)
  })
  it('Apple of Idun 10 raises max HP by 5 + 20 + 4 + 5 percent and heals 30 + 50 + 20 + 50 every 6 s (status.cpp:12504; skill.cpp:534)',()=>{
    const f=band(10),max=f.ally.maxHp
    cast(f,'BA_APPLEIDUN',10)
    expect(f.ally.statuses.Appleidun!.vals).toEqual([34])
    expect(f.ally.maxHp).toBe(max+Math.trunc(max*34/100))
    f.ally.hp=100
    f.at(6000)
    expect(f.ally.hp).toBe(250)
    expect(f.step.events!.filter(e=>e.kind==='heal').map(e=>e.targetId)).toEqual([f.ally.id])
  })
  it('a song lingers 20 s (skill_get_time2) on players after the performance stops',()=>{
    const f=band();cast(f,'BA_WHISTLE',5)
    f.at(5000);stopPerformance(f.step,f.bard)
    expect(f.ally.statuses.Whistle!.endsAtMs).toBe(25000)
    expect(f.enc.zones).toEqual([])
    f.at(25000);expect(f.ally.statuses.Whistle).toBeUndefined()
  })
  it('Bard keeps Pang Voice unregistered: pre-Renewal it only confuses, which has no effect without a map',()=>{
    expect(hasSkillHandler(1010)).toBe(false)
  })
})
