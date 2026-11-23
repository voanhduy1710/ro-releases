import {describe,expect,it} from 'vitest'
import type {Stats} from '@ro-idle/game-data'
import {skillTest} from '../testkit.ts'
import {skillHandler} from '../registry.ts'
import {statusHandler,attackPercentOf} from '../../statuses/registry.ts'
import {criticalChance} from '../../combat/critical.ts'
import {skillCoverage} from '../coverage.ts'
import {loadTestData} from '../../data/test-data.ts'
import type {Rng} from '../../rng.ts'
import type {Combatant} from '../../state/types.ts'
import '../all.ts'
import './sniper.ts'

const TARGET:Partial<Combatant>={mobId:1002,level:70,hp:100000,maxHp:100000,def:0,def2:0,mdef:0,mdef2:0,flee:0,element:'Neutral',elementLevel:1,size:'Medium',race:'Formless',stats:{str:1,agi:0,vit:0,int:0,dex:1,luk:0}}
function sniper(skills:Record<string,number>={},misc?:{dex:number;int:number}){
  const f=skillTest({job:'Sniper',stats:{dex:150},skills,target:{...TARGET}})
  f.player.baseAtk=0;f.player.weapon={atk:100,level:1,type:'Bow',element:'Neutral',refine:0}
  if(misc!==undefined) f.player.stats={...f.player.stats,dex:misc.dex,int:misc.int}
  return f
}
type F=ReturnType<typeof sniper>
const damages=(f:F)=>f.step.events!.filter(e=>e.kind==='skillDamage').map(e=>e.damage)
const second=(f:F)=>{const m2={...f.monster,id:'m2',statuses:{}};f.enc.monsters.push(m2);return m2}
/** Every hit roll lands; the critical roll `int(0, 999)` answers `roll`. */
const fixedRng=(roll:number):Rng=>({next:()=>0,int:(lo,hi)=>hi===999?roll:lo,chance:()=>true,state:()=>0})

describe('Sniper reference skills',()=>{
  it.each([[1,{},{dex:50,int:30},1320],[5,{},{dex:50,int:30},3000],[5,{HT_STEELCROW:10},{dex:99,int:1},3950]] as const)(
    'Falcon Assault %i: Blitz Beat × 5 hits × (150 + 70 × level)% (battle.cpp:6387-6394)',(level,skills,stats,damage)=>{
      const f=sniper({...skills},stats);second(f)
      skillHandler(381)!.use(f.context('SN_FALCONASSAULT',level))
      expect(damages(f)).toEqual([damage])
    })
  it.each([[1,250],[5,450]])('Sharp Shooting %i: (200 + 50 × level)% on every monster, DEF applies without a critical (focusedarrowstrike.cpp:25)',(level,ratio)=>{
    const f=sniper();f.player.critical=100;second(f)
    f.enc.monsters.forEach(m=>{m.def=50})
    // Chance 100 + 200 - 0 = 300 of 1000: a roll of 300 is not a critical. Hard DEF 50 halves the 100-ATK roll.
    f.step.rng=fixedRng(300)
    skillHandler(382)!.use({...f.context('SN_SHARPSHOOTING',level),rng:f.step.rng})
    expect(damages(f)).toEqual([ratio/2,ratio/2])
  })
  it('Sharp Shooting criticals ignore DEF and roll damage like a normal hit (battle.cpp:3080-3086, 4173)',()=>{
    const f=sniper();f.player.critical=100;f.monster.def=50
    f.player.weapon={...f.player.weapon,atk:120};f.player.stats={...f.player.stats,dex:50}
    // Bow roll: min DEX 50 x 120 / 100 = 60 up to 120; the rng's low end gives 60. A BDMG_CRIT roll would take 120.
    // 60 x 250% = 150, hard DEF 50 ignored.
    f.step.rng=fixedRng(299)
    skillHandler(382)!.use({...f.context('SN_SHARPSHOOTING',1),rng:f.step.rng})
    expect(damages(f)).toEqual([150])
  })
  it('Sharp Shooting adds 200 to the critical chance but no ammunition critical (battle.cpp:3047, 3080-3086)',()=>{
    const f=sniper();f.player.critical=100;f.monster.stats={...f.monster.stats,luk:10}
    expect(criticalChance(f.player,f.monster,{bonus:200})).toBe(100+200-20)
    expect(criticalChance(f.player,f.monster)).toBe(80)
  })
  it.each([[1,140],[5,700]])('Sharp Shooting %i cast by a monster uses its splash ratio 140 × level (focusedarrowstrike.cpp:14-16)',(level,damage)=>{
    const f=sniper()
    const monster={...f.monster,id:'m9',kind:'monster' as const,critical:0,atkMin:100,atkMax:100,baseAtk:0,hit:1000}
    f.enc.monsters.push(monster)
    const ctx={...f.context('SN_SHARPSHOOTING',level),caster:monster,target:f.player,rng:fixedRng(0)}
    f.player.def=0;f.player.def2=0;f.player.flee=0;f.player.hp=f.player.maxHp=100000
    skillHandler(382)!.use(ctx)
    expect(f.step.events!.find(e=>e.kind==='skillDamage'&&e.targetId===f.player.id)).toMatchObject({damage})
  })
  it('True Sight 1: all stats +5, critical +10, Hit +3, attack +2% (status.cpp:6771-7127, 7513-7552, 11630-11632; battle.cpp:4370)',()=>{
    const handler=statusHandler('Truesight')!,status={level:1,endsAtMs:30000,vals:[]}
    const stats:Stats={str:1,agi:2,vit:3,int:4,dex:5,luk:6}
    handler.stats!(status,stats,()=>0)
    expect(stats).toEqual({str:6,agi:7,vit:8,int:9,dex:10,luk:11})
    const f=sniper(),self={...f.player,critical:50,hit:100}
    handler.modify!(status,self)
    expect([self.critical,self.hit]).toEqual([60,103])
  })
  it('True Sight 10 through the skill: +100 critical, +30 Hit and +20% attack on a 150% arrow (Phantasmic Arrow 180)',()=>{
    const f=sniper()
    const before={critical:f.player.critical,hit:f.player.hit,str:f.player.stats.str}
    skillHandler(380)!.use({...f.context('SN_SIGHT',10),target:f.player})
    expect(f.player.statuses.TrueSight ?? f.player.statuses.Truesight).toMatchObject({level:10,endsAtMs:30000})
    expect(attackPercentOf(f.player)).toBe(120)
    expect(f.player.stats.str).toBe(before.str+5)
    expect(f.player.hit-before.hit).toBe(30+5)
    // +100 (status.cpp:11631) plus LUK 1 -> 6: trunc(60/3)-trunc(10/3)=17 (status.cpp critical from LUK).
    expect(f.player.critical-before.critical).toBe(117)
    f.player.baseAtk=0;f.player.weapon={atk:100,level:1,type:'Bow',element:'Neutral',refine:0}
    f.player.stats={...f.player.stats,dex:150}
    skillHandler(1009)!.use(f.context('HT_PHANTASMIC',1))
    expect(damages(f)).toEqual([180])
  })
  it.each([[1,1,130000],[10,5,400000]])('Wind Walk %i: Flee +%i for the whole party, duration1 (status.cpp:11347-11348; windwalker.cpp:22)',(level,flee,ms)=>{
    const f=sniper()
    const ally={...f.player,id:'c2',statuses:{}};f.enc.players.push(ally)
    skillHandler(383)!.use({...f.context('SN_WINDWALK',level),target:f.player})
    for(const member of f.enc.players) expect(Object.entries(member.statuses).find(([name])=>name.toLowerCase()==='windwalk')?.[1]).toMatchObject({level,endsAtMs:ms})
    const self={...f.player,flee:100}
    statusHandler('Windwalk')!.modify!({level,endsAtMs:ms},self)
    expect(self.flee).toBe(100+flee)
  })
  it('every Sniper tree skill is registered, skipped or excluded exactly once',()=>{
    expect(skillCoverage(loadTestData(),['Sniper'],{HT_REMOVETRAP:{},HT_SPRINGTRAP:{},HT_TALKIEBOX:{},HT_POWER:{},AC_MAKINGARROW:{}},[])).toEqual([])
  })
})
