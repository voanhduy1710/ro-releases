import {describe,expect,it} from 'vitest'
import {skillTest} from '../testkit.ts'
import {skillHandler,hasSkillHandler} from '../registry.ts'
import {skillCost} from '../pipeline.ts'
import {healAmount} from '../acolyte.ts'
import {hasStatus} from '../../statuses/engine.ts'
import {hurt} from '../../fight/damage.ts'
import {regenBasisPoints} from '../../rules/rest.ts'
import {skillCoverage} from '../coverage.ts'
import {loadTestData} from '../../data/test-data.ts'
import './high-priest.ts'
import '../all.ts'

const weapon=(amount:number)=>({sourceId:'m1',amount,kind:'weapon' as const,ranged:false,skillId:null,blocked:false})

describe('High Priest reference skills',()=>{
  it('Meditatio adds 2% per level to Heal before it is halved against the Undead (skill.cpp:586-596, 603)',()=>{
    const f=skillTest({job:'High_Priest',skills:{HP_MEDITATIO:10}}),plain=skillTest({job:'High_Priest'})
    // INT 2 with the job bonus: (70 + 2) / 8 x (4 + 5 x 8) = 396; + 396 x 20 / 100 = 475; halved 237.
    expect(f.player.stats.int).toBe(2)
    expect(healAmount(plain.context('AL_HEAL',5),plain.player,false)).toBe(396)
    expect(healAmount(f.context('AL_HEAL',5),f.player,false)).toBe(475)
    expect(healAmount(f.context('AL_HEAL',5),f.monster,true)).toBe(237)
  })
  it('Meditatio raises max SP by 1% per level as a status rate (status.cpp:3353-3354, 3546-3547)',()=>{
    const f=skillTest({job:'High_Priest',skills:{HP_MEDITATIO:10}}),plain=skillTest({job:'High_Priest'})
    const base=f.step.data.job('High_Priest')!.baseSp[69]!*(1+plain.player.stats.int/100)*1.25
    expect(plain.player.maxSp).toBe(Math.trunc(base))
    expect(f.player.maxSp).toBe(Math.trunc(base+Math.trunc(base*10/100)))
  })
  it('Meditatio adds 3% per level of SP regeneration: 12 basis points per level of the 400 rest rate (status.cpp:5296-5299)',()=>{
    const f=skillTest({job:'High_Priest',skills:{HP_MEDITATIO:10}}),character=f.draft.state.characters.c1!
    expect(regenBasisPoints(character).sp-regenBasisPoints({...character,skills:{}}).sp).toBe(120)
  })
  it('Mana Recharge takes 4% per level off every SP cost (status.cpp:4659-4660)',()=>{
    const f=skillTest({job:'High_Priest',skills:{HP_MANARECHARGE:5}}),plain=skillTest({job:'High_Priest'})
    const heal=f.step.data.skillByName('AL_HEAL')!
    expect(skillCost(heal,10,plain.player).sp).toBe(40)
    expect(skillCost(heal,10,f.player).sp).toBe(32)
  })
  it('Assumptio halves all damage taken, ends Kyrie, and never lands on a monster (assumptio.cpp:13-21; battle.cpp:1818-1826; status.yml)',()=>{
    const f=skillTest({job:'High_Priest'})
    f.player.statuses={Kyrie:{level:1,endsAtMs:120000,vals:[500,5]}}
    skillHandler(361)!.use({...f.context('HP_ASSUMPTIO',1),target:f.player})
    expect(f.player.statuses.Assumptio).toMatchObject({level:1,endsAtMs:20000})
    expect(hasStatus(f.player,'Kyrie')).toBe(false)
    expect(hurt(f.step,f.monster,f.player,101,weapon(101))).toBe(50)
    expect(hurt(f.step,f.monster,f.player,100,{...weapon(100),kind:'magic',skillId:19})).toBe(50)
    expect(skillHandler(361)!.usableOn!(f.player,f.monster,f.enc)).toBe(false)
    skillHandler(361)!.use({...f.context('HP_ASSUMPTIO',1),target:f.monster})
    expect(hasStatus(f.monster,'Assumptio')).toBe(false)
  })
  it('High Priest tree: every skill is registered or on the approved skip list; Basilica stays unregistered',()=>{
    expect(hasSkillHandler(362)).toBe(false)
    expect(skillCoverage(loadTestData(),['High_Priest'],{AL_TELEPORT:{},AL_WARP:{},AL_HOLYWATER:{},HP_BASILICA:{}},[])).toEqual([])
  })
})
