import {describe,expect,it} from 'vitest'
import {skillTest} from '../testkit.ts'
import {skillHandler,hasSkillHandler} from '../registry.ts'
import {skillProblem} from '../pipeline.ts'
import {applyStatus,hasStatus,tickStatusesAt} from '../../statuses/engine.ts'
import {physicalDamage,physicalDamageByHand} from '../../combat/physical.ts'
import {hurt} from '../../fight/damage.ts'
import {stepEncounter} from '../../fight/step.ts'
import {createRng,type Rng} from '../../rng.ts'
import '../all.ts'

const plainTarget={level:70,hp:100000,maxHp:100000,def:0,def2:0,mdef:0,flee:0,element:'Neutral' as const,elementLevel:1,size:'Medium' as const,stats:{str:0,agi:0,vit:0,int:0,dex:0,luk:0}}
function fixed(skills:Record<string,number>={}){
  const f=skillTest({job:'Assassin',stats:{dex:150},skills,target:plainTarget})
  f.player.baseAtk=0;f.player.weapon={atk:80,level:1,type:'Katar',element:'Neutral',refine:0}
  return f
}
function scripted(ints:number[]=[],answers:boolean[]=[]){
  const rates:number[]=[]
  const rng:Rng={next:()=>0,int:()=>ints.shift() ?? 0,chance:r=>{rates.push(r);return answers.shift() ?? true},state:()=>0}
  return {rng,rates}
}
function use(f:ReturnType<typeof fixed>,name:string,level:number,rng?:Rng){
  if(rng!==undefined)f.step.rng=rng
  const ctx=f.context(name,level)
  skillHandler(ctx.skill.id)!.use({...ctx,rng:f.step.rng})
  return f.step.events!.filter(e=>e.kind==='skillDamage').map(e=>e.damage)
}
/** Starting a status rebuilds the player from its gear: put the fixed katar back. */
function rearm(f:ReturnType<typeof fixed>){f.player.baseAtk=0;f.player.weapon={atk:80,level:1,type:'Katar',element:'Neutral',refine:0}}
function second(f:ReturnType<typeof fixed>){const m={...f.monster,id:'m2',statuses:{}};f.enc.monsters.push(m);return m}

describe('Assassin reference skills',()=>{
  it.each([[1,280],[10,640]])('Sonic Blow %i: 200 + 50 x level over 8 shown hits (sonicblow.cpp:24)',(level,expected)=>{
    expect(use(fixed(),'AS_SONICBLOW',level)).toEqual([expected])
  })
  it('Sonic Acceleration raises Sonic Blow 10 to 880% and its stun is 30% (sonicblow.cpp:26,36)',()=>{
    const f=fixed({AS_SONICACCEL:1}),{rng,rates}=scripted()
    expect(use(f,'AS_SONICBLOW',10,rng)).toEqual([704])
    expect(rates).toEqual([3000])
    expect(f.monster.statuses.Stun).toMatchObject({endsAtMs:5000})
  })
  it('Katar Mastery 10 adds 30 after defence, before the shown-hit split (battle.cpp:2394)',()=>{
    expect(use(fixed({AS_KATAR:10}),'AS_SONICBLOW',10)).toEqual([664])
  })
  it.each([[1,96],[5,160]])('Grimtooth %i hits every enemy at 100 + 20 x level and slows monsters (grimtooth.cpp:13,27)',(level,expected)=>{
    const f=fixed(),m2=second(f)
    expect(use(f,'AS_GRIMTOOTH',level)).toEqual([expected,expected])
    expect(f.monster.statuses.Quagmire).toMatchObject({level:0,endsAtMs:1000})
    expect(hasStatus(m2,'Quagmire')).toBe(true)
  })
  it('Grimtooth needs Hiding and a katar (skill data)',()=>{
    const f=fixed({AS_GRIMTOOTH:5}),character=f.draft.state.characters.c1!
    const action={kind:'skill' as const,skillId:137,level:5}
    f.player.statuses={}
    expect(skillProblem(character,f.player,action,f.enc,f.step.data,0,null,f.monster)).toBe('status')
    f.player.statuses={Hiding:{level:1,endsAtMs:30000}}
    expect(skillProblem(character,f.player,action,f.enc,f.step.data,0,null,f.monster)).toBeNull()
  })
  it('Righthand and Lefthand Mastery 5 lift dual daggers from 50% / 30% to 100% / 80% (battle.cpp:5046,5059)',()=>{
    const f=fixed()
    Object.assign(f.player,{weapon:{atk:100,level:1,type:'Dagger',element:'Neutral',refine:0},leftWeapon:{atk:100,level:1,type:'Dagger',element:'Neutral',refine:0}})
    f.monster.size='Small'
    expect(physicalDamageByHand(f.player,f.monster,{critical:false},createRng(1),f.step.data)).toEqual({right:50,left:30})
    f.player.skills={132:5,133:5}
    expect(physicalDamageByHand(f.player,f.monster,{critical:false},createRng(1),f.step.data)).toEqual({right:100,left:80})
  })
  it('Enchant Poison makes the weapon Poison and normal hits poison at 2.5% + 0.5% per level (status.cpp:10935)',()=>{
    const f=fixed()
    skillHandler(138)!.use({...f.context('AS_ENCHANTPOISON',10),target:f.player})
    expect(f.player.statuses.EncPoison).toMatchObject({level:10,endsAtMs:165000})
    expect(f.player.weapon.element).toBe('Poison')
    const {rng,rates}=scripted();f.step.rng=rng
    hurt(f.step,f.player,f.monster,10,{sourceId:'c1',amount:10,kind:'weapon',ranged:false,skillId:null,blocked:false})
    expect(rates).toEqual([750])
    expect(hasStatus(f.monster,'Poison')).toBe(true)
  })
  it('Poison React blocks a Poison attacker, then boosts the next normal attack by 30% per level and poisons at 50%',()=>{
    const f=fixed({AS_POISONREACT:10})
    use(f,'AS_POISONREACT',10);rearm(f)
    expect(f.player.statuses.PoisonReact).toMatchObject({vals:[5,50,0,10],endsAtMs:60000})
    f.monster.element='Poison';f.monster.hit=10000
    const hp=f.player.hp
    f.step.world=null
    f.enc.next={[f.monster.id]:100}
    const after=stepEncounter(f.enc,100,createRng(7),f.step.data).encounter
    const player=after.players[0]!,monster=after.monsters[0]!
    expect(player.hp).toBe(hp)
    expect(player.statuses.PoisonReact!.vals).toEqual([5,50,1,10])
    expect(physicalDamage(player,{...monster,element:'Neutral'},{critical:false},createRng(1),f.step.data)).toBe(320)
    const {rng,rates}=scripted();f.step.rng=rng;f.step.enc=after
    hurt(f.step,player,monster,10,{sourceId:'c1',amount:10,kind:'weapon',ranged:false,skillId:null,blocked:false})
    expect(rates).toEqual([5000])
    expect(hasStatus(player,'PoisonReact')).toBe(false)
  })
  it('Poison React autocasts Envenom 5 at a weapon attacker 50% of the time and spends a charge (battle.cpp:5196-5205)',()=>{
    const f=fixed({AS_POISONREACT:10})
    use(f,'AS_POISONREACT',10);rearm(f)
    const {rng,rates}=scripted();f.step.rng=rng
    hurt(f.step,f.monster,f.player,10,{sourceId:f.monster.id,amount:10,kind:'weapon',ranged:false,skillId:null,blocked:false})
    expect(rates[0]).toBe(5000)
    // Envenom 5: 100% of 80 + 75, as Poison against a Neutral target.
    expect(f.step.events!.filter(e=>e.kind==='skillDamage').map(e=>e.damage)).toEqual([155])
    expect(f.player.statuses.PoisonReact!.vals![0]).toBe(4)
  })
  it('Venom Dust lays a poison zone for 5 s per level that poisons every enemy (skill.cpp:7054-7056)',()=>{
    const f=fixed(),m2=second(f)
    use(f,'AS_VENOMDUST',2)
    expect(f.enc.zones).toEqual([expect.objectContaining({skillId:140,endsAtMs:10000,tickMs:1000})])
    expect(hasStatus(f.monster,'Poison')&&hasStatus(m2,'Poison')).toBe(true)
    expect(f.step.data.skillByName('AS_VENOMDUST')!.requires.items).toEqual([{itemId:716,amount:1,level:null}])
  })
  it('Venom Splasher waits for 3/4 HP, then blasts every enemy at 500 + 50 x level + 20 x Poison React level',()=>{
    const f=fixed({AS_POISONREACT:10}),m2=second(f)
    expect(skillHandler(141)!.usableOn!(f.player,f.monster)).toBe(false)
    f.monster.hp=75000
    expect(skillHandler(141)!.usableOn!(f.player,f.monster)).toBe(true)
    use(f,'AS_SPLASHER',10)
    expect(f.monster.statuses.Splasher).toMatchObject({level:10,endsAtMs:2500})
    f.step.atMs=2500;f.enc.nowMs=2500;tickStatusesAt(f.step)
    // The marked Poring is rebuilt from its data when the countdown starts: its VIT 1 soft DEF takes 1 off.
    expect(f.step.events!.filter(e=>e.kind==='skillDamage').map(e=>e.damage)).toEqual([959,960])
    expect(hasStatus(m2,'Poison')).toBe(true)
  })
  it('Venom Splasher 1 without Poison React deals 550% and counts down 11.5 s',()=>{
    const f=fixed();f.monster.hp=1000
    use(f,'AS_SPLASHER',1)
    expect(f.monster.statuses.Splasher).toMatchObject({endsAtMs:11500})
    f.step.atMs=11500;f.enc.nowMs=11500;tickStatusesAt(f.step)
    expect(f.step.events!.filter(e=>e.kind==='skillDamage').map(e=>e.damage)).toEqual([439])
  })
  it('Venom Knife throws its ammunition: base worked out as a shot plus the knife, Poison 100%',()=>{
    const f=fixed();f.player.arrowAtk=30
    // Hit roll, then the shot's base 64..79 (DEX x weapon / 100 of 80) and the knife's 0..29.
    expect(use(f,'AS_VENOMKNIFE',1,scripted([0,64,29]).rng)).toEqual([93])
    expect(hasStatus(f.monster,'Poison')).toBe(true)
  })
  it('Cloaking toggles an open-ended status that another skill ends',()=>{
    const f=fixed()
    use(f,'AS_CLOAKING',3)
    expect(f.player.statuses.Cloaking).toMatchObject({level:3,nextTickAtMs:2000})
    use(f,'AS_CLOAKING',3)
    expect(hasStatus(f.player,'Cloaking')).toBe(false)
    expect(applyStatus(f.step,f.player,'Cloaking',{source:f.player,level:3,durationMs:100000,ratePer10000:10000})).toBe(true)
  })
  it('registers every kept Assassin skill',()=>{
    for(const name of ['AS_RIGHT','AS_LEFT','AS_KATAR','AS_SONICACCEL','AS_CLOAKING','AS_SONICBLOW','AS_GRIMTOOTH','AS_ENCHANTPOISON','AS_POISONREACT','AS_VENOMDUST','AS_SPLASHER','AS_VENOMKNIFE'])
      expect(hasSkillHandler(fixed().step.data.skillByName(name)!.id),name).toBe(true)
  })
})
