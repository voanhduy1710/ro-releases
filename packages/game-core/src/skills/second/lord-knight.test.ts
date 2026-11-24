import {describe,expect,it} from 'vitest'
import {skillTest} from '../testkit.ts'
import {skillHandler} from '../registry.ts'
import {hurt} from '../../fight/damage.ts'
import {applyStatus,tickStatusesAt,hasStatus} from '../../statuses/engine.ts'
import {endStatuses} from '../../fight/status-changes.ts'
import {regenBasisPoints} from '../../rules/rest.ts'
import {physicalDamage} from '../../combat/physical.ts'
import {createRng} from '../../rng.ts'
import './lord-knight.ts'
import './crusader.ts'

function fixed(){
  const f=skillTest({job:'Lord_Knight',stats:{str:30,dex:150},target:{hp:100000,maxHp:100000,def:0,def2:0,flee:0,element:'Neutral',size:'Medium'}})
  f.player.baseAtk=0;f.player.weapon={atk:100,level:1,type:'1hSword',element:'Neutral',refine:0}
  return f
}
describe('Lord Knight reference skills',()=>{
  it('monster Spiral Pierce reuses the base roll and is ranged miscellaneous damage (battle.cpp:4040; spiralpierce.cpp:18-19)',()=>{
    const f=fixed()
    f.monster.atkMin=f.monster.atkMax=100;f.monster.baseAtk=30;f.monster.stats.str=30
    f.player.def=f.player.def2=f.player.flee=0;f.player.size='Small'
    f.player.statuses={AutoGuard:{level:10,endsAtMs:10000,vals:[100]},Defender:{level:5,endsAtMs:10000,vals:[80]}}
    skillHandler(397)!.use({...f.context('LK_SPIRALPIERCE',5),caster:f.monster,target:f.player})
    // floor((100+30+3^2)*125/100)*5 = 865; neither weapon-only protection applies.
    expect(f.step.events!.find(e=>e.kind==='skillDamage')).toMatchObject({damage:865})
  })
  it.each([[1,140],[5,300]])('Head Crush %i uses its ratio and cannot target bosses',(level,expected)=>{
    const f=fixed(),ctx=f.context('LK_HEADCRUSH',level),handler=skillHandler(ctx.skill.id)!
    handler.use(ctx)
    expect(f.step.events!.find(e=>e.kind==='skillDamage')).toMatchObject({damage:expected})
    expect(handler.usableOn!(f.player,{...f.monster,monsterClass:'Boss'})).toBe(false)
  })
  it('Parrying level 10 blocks at 49 percent roll but not 50; magic and Cart Termination bypass it',()=>{
    const f=fixed(),ctx=f.context('LK_PARRYING',10)
    f.step.world=null;skillHandler(ctx.skill.id)!.use(ctx)
    f.step.rng={next:()=>0,int:()=>49,chance:()=>false,state:()=>0}
    expect(hurt(f.step,f.monster,f.player,100)).toBe(0)
    f.step.rng={next:()=>0,int:()=>50,chance:()=>false,state:()=>0}
    expect(hurt(f.step,f.monster,f.player,100)).toBe(100)
    f.step.rng={next:()=>0,int:()=>0,chance:()=>false,state:()=>0}
    expect(hurt(f.step,f.monster,f.player,100,{sourceId:f.monster.id,amount:100,kind:'magic',ranged:false,skillId:19,blocked:false})).toBe(100)
    expect(hurt(f.step,f.monster,f.player,100,{sourceId:f.monster.id,amount:100,kind:'weapon',ranged:false,skillId:485,blocked:false})).toBe(100)
  })
  it('Concentration 5 gives 50 HIT, 25 percent attack and subtracts truncated defense reductions',()=>{
    const f=fixed();f.step.world=null;f.player.def=41;f.player.def2=43
    const hit=f.player.hit,ctx=f.context('LK_CONCENTRATION',5)
    skillHandler(ctx.skill.id)!.use(ctx)
    // Manual player has no rebuild world: check the reference modifier directly via a real rebuild below.
    const g=skillTest({job:'Lord_Knight'}),before={...g.player}
    skillHandler(ctx.skill.id)!.use(g.context('LK_CONCENTRATION',5))
    expect(g.player.hit).toBe(before.hit+50)
    expect(g.player.def2).toBe(before.def2-Math.trunc(before.def2*25/100))
    expect(hasStatus(g.player,'Endure')).toBe(true)
    expect(physicalDamage({...f.player,hit,statuses:{Concentration:{level:5,endsAtMs:10000}}},f.monster,{critical:true},createRng(1),f.step.data)).toBe(125)
  })
  it('Aura Blade 5 adds 100 damage after DEF, without multiplying by skill ratio',()=>{
    const f=fixed();f.player.statuses={AuraBlade:{level:5,endsAtMs:10000}}
    f.monster.def=50
    expect(physicalDamage(f.player,f.monster,{critical:false,skill:{skillId:5,level:1,ratioPercent:130,hits:1,element:'Neutral'}},createRng(1),f.step.data)).toBe(165)
  })
  it.each([['Small',1280],['Medium',1025],['Large',765]] as const)('Spiral Pierce 5 uses 700 weight, STR30 and %s size', (size,expected)=>{
    const f=fixed();f.monster.size=size
    // Blade item 1107 has reference weight 700; assign a real weapon through the world inventory.
    const ch=f.draft.state.characters.c1!
    f.draft.state.account.storage.pieces.test={id:'test',itemId:1107,refine:0,cards:[]}
    f.draft.state.characters.c1={...ch,equipment:{rightHand:'test'}}
    const weight=f.step.data.item(1107)!.weight
    expect(weight).toBe(700)
    const ctx=f.context('LK_SPIRALPIERCE',5)
    skillHandler(ctx.skill.id)!.use(ctx)
    // floor(700*8/100)=56; 56+floor(56*250/100)+9=205; size then five hits.
    expect(f.step.events!.find(e=>e.kind==='skillDamage')).toMatchObject({damage:expected})
    expect(hasStatus(f.monster,'Ankle')).toBe(true)
  })
  it.each([[1,60],[10,150]])('Joint Beat %i selects one reference break and uses its ratio',(level,expected)=>{
    const f=fixed(),ctx=f.context('LK_JOINTBEAT',level)
    f.step.rng={next:()=>0,int:(min)=>min,chance:()=>true,state:()=>0}
    skillHandler(ctx.skill.id)!.use({...ctx,rng:f.step.rng})
    expect(f.step.events!.find(e=>e.kind==='skillDamage')).toMatchObject({damage:expected})
    expect(f.monster.statuses.JointBeat?.vals?.[0]).toBe(1)
  })
  it('Joint Beat neck doubles damage and inflicts Bleeding',()=>{
    const f=fixed();f.step.rng={next:()=>0,int:(_min,max)=>max===5?5:0,chance:()=>true,state:()=>0}
    skillHandler(399)!.use({...f.context('LK_JOINTBEAT',10),rng:f.step.rng})
    expect(f.step.events!.find(e=>e.kind==='skillDamage')).toMatchObject({damage:300})
    expect(hasStatus(f.monster,'Bleeding')).toBe(true)
  })
  it('Joint Beat neck doubles the ratio after Berserk adds 100: level 10 is (150+100)x2 = 500% (battle.cpp:4429-4431, review M5)',()=>{
    const f=fixed();f.step.rng={next:()=>0,int:(_min,max)=>max===5?5:0,chance:()=>true,state:()=>0}
    f.player.statuses={Berserk:{level:1,endsAtMs:100000,vals:[100]}}
    skillHandler(399)!.use({...f.context('LK_JOINTBEAT',10),rng:f.step.rng})
    expect(f.step.events!.find(e=>e.kind==='skillDamage')).toMatchObject({damage:500})
  })
  it.each([[8,22],[16,33],[24,12]])('Joint Beat flags %i reduce soft DEF in separate integer terms', (bits,expected)=>{
    const f=skillTest({job:'Lord_Knight',stats:{vit:43}}),base=f.player.def2
    expect(base).toBe(43)
    applyStatus(f.step,f.player,'JointBeat',{source:f.monster,level:1,durationMs:30000,ratePer10000:10000,noRateDef:true,noTickDef:true,vals:[bits]})
    expect(f.player.def2).toBe(expected)
  })
  it('Joint Beat ankle slows a still-approaching 200ms/cell monster by 50 percent',()=>{
    const f=skillTest({job:'Lord_Knight',target:1063})
    f.enc.engageCells=9;f.enc.next[f.monster.id]=1000
    applyStatus(f.step,f.monster,'JointBeat',{source:f.player,level:1,durationMs:30000,ratePer10000:10000,noRateDef:true,noTickDef:true,vals:[1]})
    expect(f.enc.next[f.monster.id]).toBe(1800)
  })
  it('Tension Relax raises the plan rest HP rate from 4 to 12 percent while active',()=>{
    const f=skillTest({job:'Lord_Knight'}),ctx=f.context('LK_TENSIONRELAX')
    skillHandler(ctx.skill.id)!.use(ctx)
    const ch=f.draft.state.characters.c1!
    expect(regenBasisPoints({...ch,statuses:f.player.statuses})).toEqual({hp:1200,sp:400})
  })
  it('Berserk triples max HP, fills HP, empties SP, nulls defenses and drains five percent every ten seconds',()=>{
    const f=skillTest({job:'Lord_Knight'}),max=f.player.maxHp,flee=f.player.flee
    f.player.hp=1
    skillHandler(359)!.use(f.context('LK_BERSERK'))
    // status_calc_maxhp_pc adds floor(unrounded HP * 200 / 100) before the final truncation.
    expect(f.player.maxHp).toBe(15634)
    expect(f.player.hp).toBe(15634)
    expect(f.player.sp).toBe(0)
    expect([f.player.def,f.player.def2,f.player.mdef,f.player.mdef2]).toEqual([0,0,0,0])
    expect(f.player.flee).toBe(flee-Math.trunc(flee/2))
    f.step.atMs=10000;f.enc.nowMs=10000;tickStatusesAt(f.step)
    expect(f.player.hp).toBe(14853)
    endStatuses(f.step,f.player,['Berserk'],'expired')
    expect(f.player.hp).toBe(100)
    expect(f.player.maxHp).toBe(max)
    expect(regenBasisPoints({...f.draft.state.characters.c1!,statuses:f.player.statuses})).toEqual({hp:0,sp:0})
  })
})
