import {describe,expect,it} from 'vitest'
import {skillTest} from '../testkit.ts'
import {skillHandler,hasSkillHandler,type SkillContext} from '../registry.ts'
import {requiredItems} from '../pipeline.ts'
import {createRng,type Rng} from '../../rng.ts'
import '../all.ts'

type Fight=ReturnType<typeof skillTest>
const lowest=():Rng=>({...createRng(1),int:(min:number)=>min})
function fixed(skills:Record<string,number>={},stats:Record<string,number>={}){
  const f=skillTest({job:'Creator',skills,stats:{dex:150,...stats},target:{def:0,def2:0,flee:0,element:'Neutral',elementLevel:1,size:'Large'}})
  f.monster.hp=f.monster.maxHp=1000000
  return f
}
function run(f:Fight,ctx:SkillContext){skillHandler(ctx.skill.id)!.use(ctx);return f.step.events!.filter(e=>e.kind==='skillDamage').map(e=>e.damage)}
function ally(f:Fight,vit:number){const p:typeof f.player={...f.player,id:'p2',statuses:{},stats:{...f.player.stats,vit},hp:1,skills:{}};f.enc.players.push(p);return p}

describe('Creator reference skills',()=>{
  it('Slim Pitcher throws Red Slim at 1-5, Yellow at 6-9, White at 10',()=>{
    const skill=fixed().step.data.skillByName('CR_SLIMPITCHER')!
    expect([1,5,6,9,10].map(level=>requiredItems(skill,level)[0]!.itemId)).toEqual([545,545,546,546,547])
  })
  it('Slim Pitcher 1: 45 × 110% = 49 once, then × each ally\'s (100 + 2 × VIT)%',()=>{
    const f=fixed({CR_SLIMPITCHER:1},{vit:50});f.step.rng=lowest();f.player.hp=1
    const other=ally(f,1)
    run(f,f.context('CR_SLIMPITCHER',1))
    expect(f.player.hp).toBe(1+98)
    expect(other.hp).toBe(1+49)
  })
  it('Slim Pitcher 10 with Potion Pitcher 5 and Potion Research 5: 325 × 275% = 893, × 102% = 910',()=>{
    const f=fixed({CR_SLIMPITCHER:10,AM_POTIONPITCHER:5,AM_LEARNINGPOTION:5});f.step.rng=lowest();f.player.hp=1
    run(f,f.context('CR_SLIMPITCHER',10))
    expect(f.player.hp).toBe(1+910)
  })
  it('Full Chemical Protection covers every worn slot and gives the coat back when there is none',()=>{
    const f=fixed(),refunds:number[][]=[];f.player.weapon={...f.player.weapon,type:'1hAxe'}
    run(f,{...f.context('CR_FULLPROTECTION',1),target:f.player,refundItem:(id,amount)=>{refunds.push([id,amount])}})
    expect(f.player.statuses.Cp_Weapon).toMatchObject({endsAtMs:120000})
    expect(refunds).toEqual([])
    run(f,{...f.context('CR_FULLPROTECTION',1),refundItem:(id,amount)=>{refunds.push([id,amount])}})
    expect(Object.keys(f.monster.statuses).filter(n=>n.startsWith('Cp_'))).toEqual([])
    expect(refunds).toEqual([[7139,1]])
  })
  it.each([[1,3500],[5,17500]])('Acid Demonstration %i: 7 × 100 × 100² / (10 × 200) = 3500 per hit, one hit per level',(level,expected)=>{
    const f=fixed({},{int:100});f.monster.stats={...f.monster.stats,vit:100};f.monster.flee=10000
    expect(run(f,f.context('CR_ACIDDEMONSTRATION',level))).toEqual([expected])
  })
  it('Acid Demonstration is halved against a player',()=>{
    const f=fixed({},{int:100}),target=ally(f,100);target.hp=target.maxHp=1000000
    expect(run(f,{...f.context('CR_ACIDDEMONSTRATION',1),target})).toEqual([1750])
  })
  it('keeps Plant Cultivation unregistered',()=>{
    const f=fixed()
    expect(hasSkillHandler(f.step.data.skillByName('CR_CULTIVATION')!.id)).toBe(false)
    for(const name of ['CR_SLIMPITCHER','CR_FULLPROTECTION','CR_ACIDDEMONSTRATION'])expect(hasSkillHandler(f.step.data.skillByName(name)!.id)).toBe(true)
  })
})
