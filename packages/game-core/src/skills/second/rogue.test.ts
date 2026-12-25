import {describe,expect,it} from 'vitest'
import {skillTest} from '../testkit.ts'
import {skillHandler,hasSkillHandler} from '../registry.ts'
import {skillProblem} from '../pipeline.ts'
import {hasStatus} from '../../statuses/engine.ts'
import {attackPercentOf} from '../../statuses/registry.ts'
import {endStatuses} from '../../fight/status-changes.ts'
import {physicalDamage} from '../../combat/physical.ts'
import {hurt} from '../../fight/damage.ts'
import {createRng,type Rng} from '../../rng.ts'
import {priceAt} from '../../shop/shop.ts'
import {dressed} from '../../equipment/test-kit.ts'
import {openDraft} from '../../engine/draft.ts'
import {worldOver} from '../../engine/fight-world.ts'
import {playerFighter} from '../../engine/fighter.ts'
import {startEncounter} from '../../fight/encounter.ts'
import {monsterOf} from '../../fight/test-kit.ts'
import {loadTestData} from '../../data/test-data.ts'
import {normalizeCopiedSkills} from '../../save/normalize-copied-skill.ts'
import {addCharacter,debugGame} from '../../engine/test-kit.ts'
import {parseSave,serializeSave} from '../../save/serialize.ts'
import type {FightStep} from '../../fight/world.ts'
import type {Combatant} from '../../state/types.ts'
import '../all.ts'

const plainTarget={level:70,hp:100000,maxHp:100000,def:0,def2:0,mdef:0,flee:0,element:'Neutral' as const,elementLevel:1,size:'Small' as const,stats:{str:0,agi:0,vit:0,int:0,dex:0,luk:0}}
function fixed(skills:Record<string,number>={},target:number|Partial<Combatant>=plainTarget){
  const f=skillTest({job:'Rogue',stats:{dex:150},skills,target})
  f.player.baseAtk=0;f.player.weapon={atk:100,level:1,type:'Dagger',element:'Neutral',refine:0}
  return f
}
type Fixture=ReturnType<typeof fixed>
/** Every roll returns `ints` in turn (then 0); `chance` records each rate and answers from `answers`. */
function scripted(ints:number[]=[],answers:boolean[]=[]){
  const rates:number[]=[]
  const rng:Rng={next:()=>0,int:()=>ints.shift() ?? 0,chance:r=>{rates.push(r);return answers.shift() ?? true},state:()=>0}
  return {rng,rates}
}
function use(f:Fixture,name:string,level:number,rng?:Rng,more:{caster?:Combatant;target?:Combatant}={}){
  if(rng!==undefined)f.step.rng=rng
  const ctx={...f.context(name,level),...more,rng:f.step.rng}
  skillHandler(ctx.skill.id)!.use(ctx)
  return f.step.events!.filter(e=>e.kind==='skillDamage').map(e=>e.damage)
}
/** The monster uses a skill on the player and never misses; the damage of this use only. */
function strike(f:Fixture,name:string,level:number){
  f.monster.hit=10000
  const before=f.step.events!.length
  use(f,name,level,createRng(5),{caster:f.monster,target:f.player})
  return f.step.events!.slice(before).filter(e=>e.kind==='skillDamage').map(e=>e.damage)
}
function second(f:Fixture){const m={...f.monster,id:'m2',statuses:{}};f.enc.monsters.push(m);return m}
function setStats(fighter:Combatant,stats:Partial<Combatant['stats']>){fighter.stats={...fighter.stats,...stats}}
const character=(f:Fixture)=>f.draft.state.characters.c1!

describe('Rogue reference skills',()=>{
  it('Gank tries Steal on a normal hit at (15 x level + 55) + 10 x Steal level out of 1000 (skill.cpp:1376-1383)',()=>{
    const f=fixed({RG_SNATCHER:10,TF_STEAL:10},1002);setStats(f.player,{dex:51})
    const blow=()=>hurt(f.step,f.player,f.monster,10,{sourceId:'c1',amount:10,kind:'weapon',ranged:false,skillId:null,blocked:false})
    // 150 + 55 + 100 = 305 > 304; then Steal 10 at rate 86: Jellopy 7000 -> 6020 of 10,000.
    f.step.rng=scripted([305]).rng;blow()
    expect(f.draft.state.account.storage.stacks[909]).toBeUndefined()
    f.step.rng=scripted([304,6019]).rng;blow()
    expect(f.draft.state.account.storage.stacks[909]).toBe(1)
    expect(f.monster.stolen).toBe(1)
  })
  it('Gank does nothing for a bow or a skill',()=>{
    const f=fixed({RG_SNATCHER:10,TF_STEAL:10},1002)
    const ints=[0,0];f.step.rng=scripted(ints).rng
    hurt(f.step,f.player,f.monster,10,{sourceId:'c1',amount:10,kind:'weapon',ranged:false,skillId:5,blocked:false})
    f.player.weapon={...f.player.weapon,type:'Bow'}
    hurt(f.step,f.player,f.monster,10,{sourceId:'c1',amount:10,kind:'weapon',ranged:false,skillId:null,blocked:false})
    expect(ints).toHaveLength(2)
    expect(f.monster.stolen).toBeUndefined()
  })
  it('Steal Coin 10 with DEX 100, LUK 20 at the same level succeeds below 160 of 1000 and takes 8-10 x level + level (mug.cpp:19-33)',()=>{
    const f=fixed({RG_STEALCOIN:10});setStats(f.player,{dex:100,luk:20})
    use(f,'RG_STEALCOIN',10,scripted([1160]).rng)
    expect(f.draft.state.account.zeny).toBe(0)
    use(f,'RG_STEALCOIN',10,scripted([1159,600]).rng)
    expect(f.draft.state.account.zeny).toBe(670)
    expect(f.monster.stolen).toBe(2)
    expect(skillHandler(211)!.usableOn!(f.player,f.monster)).toBe(false)
    expect(skillHandler(211)!.usableOn!(f.player,f.player)).toBe(false)
  })
  it.each([[1,340],[10,700]])('Back Stab %i hits for 300 + 40 x level and never misses (backstab.cpp:20)',(level,expected)=>{
    const f=fixed()
    f.enc.players.unshift({...f.player,id:'c2'})
    // The monster aims at the other member (stage 4 `targetId`), so the Rogue is behind it.
    f.monster.targetId='c2'
    f.monster.flee=10000
    expect(use(f,'RG_BACKSTAP',level)).toEqual([expected])
  })
  it('Back Stab fails against a target aiming at the Rogue unless the Rogue is hidden, and ends Hiding',()=>{
    const f=fixed()
    expect(use(f,'RG_BACKSTAP',10)).toEqual([])
    f.player.statuses={Hiding:{level:1,endsAtMs:30000}}
    const dealt=use(f,'RG_BACKSTAP',10,createRng(3))
    expect(hasStatus(f.player,'Hiding')).toBe(false)
    // Ending Hiding rebuilds the Rogue from its own gear before the blow.
    expect(dealt).toEqual([physicalDamage(f.player,f.monster,{critical:false,skill:{skillId:212,level:10,ratioPercent:700,hits:1,element:f.player.weapon.element}},createRng(3),f.step.data)])
  })
  it('Back Stab with a bow adds only half its bonus: 100 + (200 + 40 x level) / 2',()=>{
    const f=fixed();f.enc.players.unshift({...f.player,id:'c2'});f.monster.targetId='c2'
    f.player.weapon={atk:100,level:1,type:'Bow',element:'Neutral',refine:0}
    const expected=physicalDamage({...f.player,statuses:{}},f.monster,{critical:false,skill:{skillId:212,level:10,ratioPercent:400,hits:1,element:'Neutral'}},createRng(3),f.step.data)
    expect(use(f,'RG_BACKSTAP',10,createRng(3))).toEqual([expected])
  })
  it('Raid needs Hiding, hits every enemy at 100 + 40 x level, rolls Stun and Blind at 10 + 3 x level %, then ends Hiding',()=>{
    const f=fixed({RG_RAID:5}),m2=second(f)
    const action={kind:'skill' as const,skillId:214,level:5}
    expect(skillProblem(character(f),f.player,action,f.enc,f.step.data,0,null,f.monster)).toBe('status')
    f.player.statuses={Hiding:{level:1,endsAtMs:30000}}
    expect(skillProblem(character(f),f.player,action,f.enc,f.step.data,0,null,f.monster)).toBeNull()
    const {rng,rates}=scripted([],[false,false,false,true])
    expect(use(f,'RG_RAID',5,rng)).toEqual([300,300])
    expect(rates).toEqual([2500,2500,2500,2500])
    expect(hasStatus(m2,'Blind')&&!hasStatus(m2,'Stun')).toBe(true)
    expect(hasStatus(f.player,'Hiding')).toBe(false)
  })
  it('Strip Weapon 5 on a monster: 50 x 6 + 2 x DEX difference of 1000, the attack 25% weaker for 15 s more (skill.cpp:2096-2155)',()=>{
    const f=fixed({},1023);setStats(f.player,{dex:100})
    // Orc Warrior DEX 34: 300 + 132 = 432.
    use(f,'RG_STRIPWEAPON',5,scripted([432]).rng)
    expect(hasStatus(f.monster,'Stripweapon')).toBe(false)
    use(f,'RG_STRIPWEAPON',5,scripted([431]).rng)
    // 135 s + 15 s + 5 + 500 x 66.
    expect(f.monster.statuses.Stripweapon).toMatchObject({level:5,endsAtMs:183005})
    expect(attackPercentOf(f.monster)).toBe(75)
  })
  it('Strip Shield, Armor and Helm lower a monster\'s DEF 15%, VIT 40% and INT 40% (status.cpp:6933,7016,7806)',()=>{
    const f=fixed({},1023);setStats(f.player,{dex:100})
    use(f,'RG_STRIPSHIELD',1,scripted([0]).rng)
    expect(f.monster.def).toBe(9)
    use(f,'RG_STRIPARMOR',1,scripted([0]).rng)
    // VIT 48 -> 29: soft DEF follows VIT, soft MDEF 25 + 48 / 2 becomes 25 + 29 / 2.
    expect([f.monster.stats.vit,f.monster.def2,f.monster.mdef2]).toEqual([29,29,39])
    use(f,'RG_STRIPHELM',1,scripted([0]).rng)
    // INT 25 -> 15: soft MDEF loses 10 more, MATK is worked out from the new INT.
    expect([f.monster.stats.int,f.monster.mdef2,f.monster.matkMin,f.monster.matkMax]).toEqual([15,29,19,24])
    expect(f.monster.statuses.Striphelm).toMatchObject({endsAtMs:75000+15000+1+500*66})
  })
  it('a strip skips a part under chemical protection',()=>{
    const f=fixed({},1023);setStats(f.player,{dex:100})
    f.monster.statuses={Cp_Armor:{level:5,endsAtMs:100000}}
    use(f,'RG_STRIPARMOR',5,scripted([0]).rng)
    expect(hasStatus(f.monster,'Striparmor')).toBe(false)
  })
  it('a strip takes the piece off a player for its time, and fails when nothing is worn there (status.cpp:10373-10433)',()=>{
    const data=loadTestData()
    const {character:c,state}=dressed('Rogue',{armor:{item:2301},headTop:{item:5055},rightHand:{item:1201},leftHand:{item:2101}},{baseLevel:50,stats:{str:1,agi:1,vit:1,int:1,dex:1,luk:1}})
    const draft=openDraft(state),fighter=playerFighter(c,state,data)
    const enc=startEncounter([{...fighter,hp:fighter.maxHp,sp:fighter.maxSp}],[monsterOf(data,1002)],0,data)
    const step:FightStep={enc,data,rng:scripted().rng,atMs:0,events:[],partyId:null,world:worldOver(draft,data)}
    const player=enc.players[0]!,monster=enc.monsters[0]!
    const cast=(name:string)=>{const skill=data.skillByName(name)!;skillHandler(skill.id)!.use({step,enc,data,rng:step.rng,caster:monster,target:player,skill,level:5,nowMs:0,emit:()=>{}})}
    const def=player.def
    cast('RG_STRIPARMOR')
    // Poring DEX 6 against 1 (plus job bonus): 135 s + max(1, 5 + 500 x difference), no 15 s for players.
    const dex=6-player.stats.dex
    expect(player.statuses.Striparmor).toMatchObject({endsAtMs:135000+Math.max(1,5+500*dex)})
    expect(def-player.def).toBe(1)
    expect(draft.state.characters.c1!.equipment.armor).toBe('i1')
    expect(player.weapon.type).toBe('Dagger')
    cast('RG_STRIPWEAPON')
    expect(player.weapon.type).toBe('Fist')
    cast('RG_STRIPSHIELD')
    expect(step.world!.shield!('c1')).toBeNull()
    endStatuses(step,player,['Striparmor','Stripweapon','Stripshield'])
    expect(player.def).toBe(def)
    expect(player.weapon.type).toBe('Dagger')
    // Nothing worn on the head any more: no strip.
    const {headTop:_removed,...rest}=draft.state.characters.c1!.equipment
    draft.state.characters.c1={...draft.state.characters.c1!,equipment:rest}
    cast('RG_STRIPHELM')
    expect(hasStatus(player,'Striphelm')).toBe(false)
  })
  it.each([[1,130],[5,250]])('Intimidate %i deals 100 + 30 x level (snatch.cpp:11)',(level,expected)=>{
    expect(use(fixed(),'RG_INTIMIDATE',level)).toEqual([expected])
  })
  it('Compulsion Discount takes 5 + 4 x level % off shop prices, the larger of it and Discount (pc.cpp:5689-5703)',()=>{
    const f=fixed()
    const shops=[{items:[{itemId:501,price:1000}]}] as never
    const price=(skills:Record<number,number>)=>{f.draft.state.characters.c1={...character(f),skills};return priceAt(f.draft.state,shops,501)}
    expect(price({224:10})).toBe(550)
    expect(price({224:1})).toBe(910)
    expect(price({224:1,37:10})).toBe(760)
    expect(price({224:10,37:10})).toBe(550)
  })
  it('Close Confine holds the target and gives the Rogue 10 flee for each hold plus one second (status.cpp:11487-11507)',()=>{
    const f=fixed({RG_CLOSECONFINE:1}),m2=second(f)
    const flee=f.player.flee
    use(f,'RG_CLOSECONFINE',1)
    expect(f.monster.statuses.Closeconfine2).toMatchObject({endsAtMs:10000,sourceId:'c1'})
    expect(f.player.statuses.Closeconfine).toMatchObject({endsAtMs:11000,vals:[1,10]})
    expect(f.player.flee).toBe(flee+10)
    use(f,'RG_CLOSECONFINE',1,undefined,{target:m2})
    expect(f.player.statuses.Closeconfine!.vals).toEqual([2,10])
    endStatuses(f.step,f.monster,['Closeconfine2'])
    expect(f.player.statuses.Closeconfine!.vals).toEqual([1,10])
    endStatuses(f.step,f.player,['Closeconfine'])
    expect(hasStatus(m2,'Closeconfine2')).toBe(false)
  })
  it('Plagiarism copies a copyable skill that hurts its holder, at most at its own level (skill.cpp:2534-2600, 3146-3148)',()=>{
    const f=fixed({RG_PLAGIARISM:5})
    expect(strike(f,'SM_BASH',10)[0]).toBeGreaterThan(0)
    expect(character(f).copiedSkill).toEqual({skillId:5,level:5})
    const action=(level:number)=>({kind:'skill' as const,skillId:5,level})
    expect(skillProblem(character(f),f.player,action(5),f.enc,f.step.data,0,null,f.monster)).toBeNull()
    expect(skillProblem(character(f),f.player,action(6),f.enc,f.step.data,0,null,f.monster)).toBe('notLearned')
    // A newer copy replaces it.
    expect(strike(f,'MC_MAMMONITE',3)[0]).toBeGreaterThan(0)
    expect(character(f).copiedSkill).toEqual({skillId:42,level:3})
  })
  it('Plagiarism copies nothing from a killing blow, an uncopyable or learned skill, or without the skill',()=>{
    const kill=fixed({RG_PLAGIARISM:5});kill.player.hp=1
    expect(strike(kill,'SM_BASH',10)[0]).toBeGreaterThan(0)
    expect(character(kill).copiedSkill).toBeUndefined()
    const sonic=fixed({RG_PLAGIARISM:5})
    expect(strike(sonic,'AS_SONICBLOW',10)[0]).toBeGreaterThan(0)
    expect(character(sonic).copiedSkill).toBeUndefined()
    const learned=fixed({RG_PLAGIARISM:5,SM_BASH:1})
    expect(strike(learned,'SM_BASH',10)[0]).toBeGreaterThan(0)
    expect(character(learned).copiedSkill).toBeUndefined()
    const none=fixed()
    expect(strike(none,'SM_BASH',10)[0]).toBeGreaterThan(0)
    expect(character(none).copiedSkill).toBeUndefined()
  })
  it('registers every kept Rogue skill and leaves the skipped ones out',()=>{
    const data=fixed().step.data
    for(const name of ['RG_SNATCHER','RG_STEALCOIN','RG_BACKSTAP','RG_RAID','RG_STRIPWEAPON','RG_STRIPSHIELD','RG_STRIPARMOR','RG_STRIPHELM','RG_INTIMIDATE','RG_COMPULSION','RG_PLAGIARISM','RG_CLOSECONFINE'])
      expect(hasSkillHandler(data.skillByName(name)!.id),name).toBe(true)
    for(const name of ['RG_TUNNELDRIVE','RG_GRAFFITI','RG_FLAGGRAFFITI','RG_CLEANER','RG_GANGSTER'])
      expect(hasSkillHandler(data.skillByName(name)!.id),name).toBe(false)
  })
})

describe('Character.copiedSkill in saves',()=>{
  it('caps the copy at the Plagiarism level, forgets it without Plagiarism, and is idempotent',()=>{
    const save={characters:{c1:{skills:{225:3},copiedSkill:{skillId:5,level:10}},c2:{skills:{},copiedSkill:{skillId:5,level:1}},c3:{skills:{}}}}
    const once=normalizeCopiedSkills(save) as typeof save
    expect(once.characters.c1.copiedSkill).toEqual({skillId:5,level:3})
    expect(once.characters.c2.copiedSkill).toBeNull()
    expect(once.characters.c3).toBe(save.characters.c3)
    expect(normalizeCopiedSkills(once)).toBe(once)
  })
  it('round trips a copy and rejects malformed ones without changing the written version',()=>{
    const data=loadTestData()
    const {state}=addCharacter(debugGame(),data,{job:'Rogue',baseLevel:50,jobLevel:40})
    const id=Object.keys(state.characters)[0]!
    state.characters[id]={...state.characters[id]!,skills:{...state.characters[id]!.skills,225:10},copiedSkill:{skillId:5,level:7}}
    const parsed=parseSave(serializeSave(state))
    expect('state' in parsed&&parsed.state.characters[id]!.copiedSkill).toEqual({skillId:5,level:7})
    expect('state' in parsed&&parsed.state.version).toBe(state.version)
    for(const copiedSkill of [{skillId:0,level:1},{skillId:5,level:0},{skillId:5,level:1.5},{skillId:5},'bash']){
      state.characters[id]={...state.characters[id]!,copiedSkill:copiedSkill as never}
      expect(parseSave(serializeSave(state))).toMatchObject({error:'invalid'})
    }
  })
})
